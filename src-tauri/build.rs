fn main() {
    tauri_build::build();
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu")
    {
        // Keep Tauri's Common Controls manifest. Recent MinGW toolchains
        // also inject a fallback manifest through GCC's endfile rule.
        let Ok(output) = std::process::Command::new("gcc").arg("-dumpspecs").output() else { return };
        let specs = String::from_utf8_lossy(&output.stdout);
        let Some(rule) = specs.split("*endfile:").nth(1).and_then(|s| s.trim_start().lines().next()) else { return };
        let fallback = "%{!shared:%:if-exists(default-manifest.o%s)}";
        if rule.contains(fallback) {
            let file = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("kaisonic.specs");
            std::fs::write(&file, format!("*endfile:\n{}\n\n",rule.replace(fallback,""))).unwrap();
            println!("cargo:rustc-link-arg=-specs={}",file.display());
        }
    }
}
