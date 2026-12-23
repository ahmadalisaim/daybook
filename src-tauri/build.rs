fn main() {
    tauri_build::build();
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        // Support Android devices configured with 16 KB memory pages as well as 4 KB devices.
        println!("cargo:rustc-link-arg=-Wl,-z,max-page-size=16384");
    }
}
