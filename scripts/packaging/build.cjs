const { build, Platform } = require("electron-builder");

build({
  targets: Platform.current().createTarget(),
  publish: "never",
  config: {
    appId: "com.lefelps.castrumws",
    productName: "Castrum WS",
    artifactName: "Castrum-WS-${version}-${os}-${arch}.${ext}",
    directories: { output: "release" },
    files: ["out/**/*", "resources/linux-fonts.conf"],
    publish: {
      provider: "generic",
      url: "https://github.com/LeFelps/castrum-ws/releases/latest/download/",
      channel: "latest",
    },
    detectUpdateChannel: false,
    npmRebuild: false,
    asar: process.platform !== "linux", // Fontconfig needs a real filesystem path.
    extraResources: [{ from: "resources/samples", to: "samples" }],
    linux: { target: "AppImage", category: "AudioVideo", icon: "build/icons" },
    win: { target: "nsis" },
    mac: { target: "dmg", category: "public.app-category.music" },
  },
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
