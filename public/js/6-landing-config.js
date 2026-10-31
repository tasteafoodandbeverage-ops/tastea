// ============================================================================
// CENTRALIZED LANDING & BRANDING ASSETS CONFIG
// ============================================================================

const DEFAULT_LANDING_ASSETS = {
  logo: "images/logo.png",
  divineIcon: "images/floting_icon.png",
  heroBanner: "images/model.jpg",
  landingImages: {
    item8: "images/8.jpg",
    item9: "images/9.jpg",
    item10: "images/10.jpg",
    item11: "images/11.jpg",
    item12: "images/12.jpg",
    item13: "images/13.jpg",
    staff1: "images/40882.jpg",
    staff2: "images/40883.jpg",
    staff3: "images/40884.jpg",
  },
};

let activeLandingAssets = { ...DEFAULT_LANDING_ASSETS };

// Load assets from Firebase Firestore or fallback to local defaults
async function loadLandingAssets() {
  try {
    if (typeof db !== "undefined" && db) {
      const doc = await db
        .collection("settings_rows")
        .doc("landing_assets_v1")
        .get();
      if (doc.exists && doc.data().assets) {
        activeLandingAssets = {
          ...DEFAULT_LANDING_ASSETS,
          ...doc.data().assets,
        };
      }
    }
  } catch (e) {
    console.warn("Using local fallback branding assets:", e);
  }
  applyLandingAssetsToDOM();
}

// Automatically inject dynamic asset URLs into elements with matching data-asset attributes
function applyLandingAssetsToDOM() {
  document.querySelectorAll("[data-asset-img]").forEach((el) => {
    const key = el.getAttribute("data-asset-img");
    const url = getAssetUrl(key);
    if (url) {
      if (el.tagName === "IMG") el.src = url;
      else el.style.backgroundImage = `url('${url}')`;
    }
  });
}

function getAssetUrl(key) {
  if (key.includes(".")) {
    const parts = key.split(".");
    let val = activeLandingAssets;
    for (const p of parts) {
      val = val ? val[p] : null;
    }
    return val || DEFAULT_LANDING_ASSETS[parts[0]] || "";
  }
  return activeLandingAssets[key] || DEFAULT_LANDING_ASSETS[key] || "";
}

// Auto-initialize on load
window.addEventListener("DOMContentLoaded", () => {
  loadLandingAssets();
});
