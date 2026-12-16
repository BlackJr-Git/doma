const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// expo-sqlite sur le web charge wa-sqlite.wasm : il faut déclarer wasm comme asset
// et activer l'isolation cross-origin (SharedArrayBuffer) pour le serveur de dev.
config.resolver.assetExts.push("wasm");

config.server = config.server || {};
const previousEnhance = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const wrapped = (req, res, next) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    return middleware(req, res, next);
  };
  return previousEnhance ? previousEnhance(wrapped, server) : wrapped;
};

module.exports = config;
