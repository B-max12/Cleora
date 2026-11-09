use std::fs;
use std::path::Path;

pub struct ProjectFixtures;

impl ProjectFixtures {
    pub fn create_mock_rust_project(root: &Path) -> std::io::Result<()> {
        fs::create_dir_all(root.join("src"))?;
        fs::create_dir_all(root.join("target/debug/deps"))?;
        fs::write(root.join("Cargo.toml"), "[package]\nname = \"mock\"\nversion = \"0.1.0\"\n")?;
        fs::write(root.join("src/main.rs"), "fn main() { println!(\"Hello\"); }\n")?;
        fs::write(root.join("target/debug/mock"), vec![0u8; 1024 * 50])?; // 50KB mock binary
        Ok(())
    }

    pub fn create_mock_node_project(root: &Path) -> std::io::Result<()> {
        fs::create_dir_all(root.join("src"))?;
        fs::create_dir_all(root.join("node_modules/lodash"))?;
        fs::write(root.join("package.json"), "{\"name\": \"mock-node\", \"version\": \"1.0.0\"}\n")?;
        fs::write(root.join("src/index.js"), "console.log('hi');\n")?;
        fs::write(root.join("node_modules/lodash/index.js"), vec![0u8; 1024 * 100])?; // 100KB dependency
        Ok(())
    }

    pub fn create_mock_python_project(root: &Path) -> std::io::Result<()> {
        fs::create_dir_all(root.join("src/__pycache__"))?;
        fs::write(root.join("pyproject.toml"), "[project]\nname = \"mock-py\"\n")?;
        fs::write(root.join("src/app.py"), "print('hello')\n")?;
        fs::write(root.join("src/__pycache__/app.cpython-312.pyc"), vec![0u8; 1024 * 5])?;
        Ok(())
    }
}
