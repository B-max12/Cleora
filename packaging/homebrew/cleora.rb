cask "cleora" do
  arch arm: "aarch64", intel: "x64"

  version "0.5.0"
  sha256 arm:   :no_check,
         intel: :no_check

  url "https://github.com/B-max12/Cleora/releases/download/v#{version}/Cleora_#{version}_#{arch}.dmg",
      verified: "github.com/B-max12/Cleora/"
  name "Cleora"
  desc "Offline-first storage advisor, liquid-glass disk map, lossless compressor & safe cleanup engine"
  homepage "https://github.com/B-max12/Cleora"

  livecheck do
    url :url
    strategy :github_latest
  end

  app "Cleora.app"

  zap trash: [
    "~/.local/share/cleora",
    "~/Library/Application Support/com.aurlabs.cleora",
    "~/Library/Caches/com.aurlabs.cleora",
    "~/Library/LaunchAgents/com.aurlabs.cleora.plist",
  ]
end
