use base64::Engine;
use image::imageops::FilterType;
use image::ImageFormat;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Cursor, Read};
use std::path::Path;

const PHOTO_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", "gif"];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerceptualPhotoItem {
    pub path: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub size_bytes: u64,
    pub dhash_hex: String,
    pub thumbnail_data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerceptualPhotoGroup {
    pub group_id: String,
    pub similarity_pct: u8,
    pub recommended_keep_path: String,
    pub reclaimable_bytes: u64,
    pub photos: Vec<PerceptualPhotoItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileQuickPreview {
    pub path: String,
    pub name: String,
    pub kind: String, // "image" | "text" | "binary" | "directory"
    pub size_bytes: u64,
    pub modified_at: Option<String>,
    pub image_data_url: Option<String>,
    pub image_width: Option<u32>,
    pub image_height: Option<u32>,
    pub text_excerpt: Option<String>,
}

pub struct PerceptualAnalyzer;

impl PerceptualAnalyzer {
    /// Computes a 64-bit Difference Hash (dHash) over a 9x8 grayscale thumbnail.
    pub fn compute_dhash(img: &image::DynamicImage) -> u64 {
        let gray = img.resize_exact(9, 8, FilterType::Triangle).to_luma8();
        let mut hash = 0u64;
        let mut bit = 0u32;
        for y in 0..8 {
            for x in 0..8 {
                let left = gray.get_pixel(x, y)[0];
                let right = gray.get_pixel(x + 1, y)[0];
                if left > right {
                    hash |= 1u64 << bit;
                }
                bit += 1;
            }
        }
        hash
    }

    pub fn hamming_distance(a: u64, b: u64) -> u32 {
        (a ^ b).count_ones()
    }

    fn encode_thumbnail_data_url(img: &image::DynamicImage, max_dim: u32) -> String {
        let thumb = img.thumbnail(max_dim, max_dim);
        let mut buf = Cursor::new(Vec::new());
        if thumb.write_to(&mut buf, ImageFormat::Png).is_ok() {
            let b64 = base64::engine::general_purpose::STANDARD.encode(buf.into_inner());
            format!("data:image/png;base64,{b64}")
        } else {
            String::new()
        }
    }

    /// Scans `root` for visually similar photos (resized copies, burst shots, re-saved images)
    /// using 100% offline 64-bit dHash perceptual hashing (Hamming distance <= 8).
    pub fn find_similar_photos(root: &Path, max_images: usize) -> Vec<PerceptualPhotoGroup> {
        let mut hashed: Vec<(u64, PerceptualPhotoItem)> = Vec::new();

        for entry in jwalk::WalkDir::new(root)
            .follow_links(false)
            .into_iter()
            .flatten()
        {
            if hashed.len() >= max_images {
                break;
            }
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if !PHOTO_EXTS.contains(&ext.as_str()) {
                continue;
            }
            let Ok(meta) = entry.metadata() else { continue };
            if meta.len() < 4096 || meta.len() > 60 * 1024 * 1024 {
                continue;
            }
            let Ok(img) = image::open(&path) else { continue };
            let width = img.width();
            let height = img.height();
            let dhash = Self::compute_dhash(&img);
            let thumb = Self::encode_thumbnail_data_url(&img, 96);
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            hashed.push((
                dhash,
                PerceptualPhotoItem {
                    path: path.to_string_lossy().to_string(),
                    name,
                    width,
                    height,
                    size_bytes: meta.len(),
                    dhash_hex: format!("{dhash:016x}"),
                    thumbnail_data_url: thumb,
                },
            ));
        }

        // Greedy clustering by Hamming distance <= 8 (similarity >= 87%)
        let mut used = vec![false; hashed.len()];
        let mut groups = Vec::new();

        for i in 0..hashed.len() {
            if used[i] {
                continue;
            }
            let (h_i, ref item_i) = hashed[i];
            let mut cluster = vec![item_i.clone()];
            let mut max_dist = 0u32;

            for j in (i + 1)..hashed.len() {
                if used[j] {
                    continue;
                }
                let dist = Self::hamming_distance(h_i, hashed[j].0);
                if dist <= 8 {
                    used[j] = true;
                    max_dist = max_dist.max(dist);
                    cluster.push(hashed[j].1.clone());
                }
            }

            if cluster.len() >= 2 {
                used[i] = true;
                // Sort highest resolution first, then largest file size
                cluster.sort_by(|a, b| {
                    let px_a = u64::from(a.width) * u64::from(a.height);
                    let px_b = u64::from(b.width) * u64::from(b.height);
                    px_b.cmp(&px_a).then_with(|| b.size_bytes.cmp(&a.size_bytes))
                });
                let recommended_keep_path = cluster[0].path.clone();
                let reclaimable_bytes: u64 = cluster[1..].iter().map(|p| p.size_bytes).sum();
                let similarity_pct = (((64 - max_dist) as f64 / 64.0) * 100.0).round() as u8;

                groups.push(PerceptualPhotoGroup {
                    group_id: format!("pgrp-{}", uuid::Uuid::new_v4()),
                    similarity_pct,
                    recommended_keep_path,
                    reclaimable_bytes,
                    photos: cluster,
                });
            }
        }

        groups.sort_by_key(|g| std::cmp::Reverse(g.reclaimable_bytes));
        groups.truncate(40);
        groups
    }

    /// Generates a safe Spacebar Quick Preview (thumbnail for images, 4 KB UTF-8 excerpt for text).
    pub fn quick_preview(path: &Path) -> Result<FileQuickPreview, String> {
        let meta = fs::metadata(path).map_err(|e| format!("Cannot read metadata: {e}"))?;
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| path.to_string_lossy().to_string());
        let modified_at = meta.modified().ok().map(|t| {
            let dt: chrono::DateTime<chrono::Utc> = t.into();
            dt.to_rfc3339()
        });

        if meta.is_dir() {
            return Ok(FileQuickPreview {
                path: path.to_string_lossy().to_string(),
                name,
                kind: "directory".into(),
                size_bytes: 0,
                modified_at,
                image_data_url: None,
                image_width: None,
                image_height: None,
                text_excerpt: None,
            });
        }

        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();

        if PHOTO_EXTS.contains(&ext.as_str())
            && meta.len() <= 40 * 1024 * 1024
            && let Ok(img) = image::open(path)
        {
            let w = img.width();
            let h = img.height();
            let data_url = Self::encode_thumbnail_data_url(&img, 480);
            return Ok(FileQuickPreview {
                path: path.to_string_lossy().to_string(),
                name,
                kind: "image".into(),
                size_bytes: meta.len(),
                modified_at,
                image_data_url: Some(data_url),
                image_width: Some(w),
                image_height: Some(h),
                text_excerpt: None,
            });
        }

        // Attempt safe 4 KB UTF-8 text preview
        let mut f = File::open(path).map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; 4096];
        let n = f.read(&mut buf).unwrap_or(0);
        buf.truncate(n);
        let is_probably_text = !buf.contains(&0u8) && std::str::from_utf8(&buf).is_ok();

        if is_probably_text {
            Ok(FileQuickPreview {
                path: path.to_string_lossy().to_string(),
                name,
                kind: "text".into(),
                size_bytes: meta.len(),
                modified_at,
                image_data_url: None,
                image_width: None,
                image_height: None,
                text_excerpt: Some(String::from_utf8_lossy(&buf).to_string()),
            })
        } else {
            Ok(FileQuickPreview {
                path: path.to_string_lossy().to_string(),
                name,
                kind: "binary".into(),
                size_bytes: meta.len(),
                modified_at,
                image_data_url: None,
                image_width: None,
                image_height: None,
                text_excerpt: None,
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageBuffer, Rgb};

    #[test]
    fn test_perceptual_dhash_matches_resized_photos_and_keeps_high_res() {
        let tmp = tempfile::tempdir().unwrap();
        // Create a deterministic horizontal gradient image at 160x160 and a resized 80x80 version
        let hi: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::from_fn(160, 160, |x, y| {
            Rgb([(x as u8).saturating_mul(1), (y as u8).saturating_mul(1), ((x + y) / 2) as u8])
        });
        let hi_path = tmp.path().join("photo_high.png");
        hi.save(&hi_path).unwrap();

        let lo = image::DynamicImage::ImageRgb8(hi).resize_exact(80, 80, FilterType::Triangle);
        let lo_path = tmp.path().join("photo_low.png");
        lo.save(&lo_path).unwrap();

        let groups = PerceptualAnalyzer::find_similar_photos(tmp.path(), 50);
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].recommended_keep_path, hi_path.to_string_lossy());
        assert!(groups[0].similarity_pct >= 88);

        let preview = PerceptualAnalyzer::quick_preview(&hi_path).unwrap();
        assert_eq!(preview.kind, "image");
        assert_eq!(preview.image_width, Some(160));
    }
}
