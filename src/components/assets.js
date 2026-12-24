// Every master in src/assets, looked up by name.
const files = import.meta.glob("../assets/*.png", { eager: true });

export function asset(name) {
  const file = files[`../assets/${name}.png`];
  if (!file) throw new Error(`Unknown image: ${name}`);
  return file.default;
}

// Masters that hold more pixels than their photo really has (see SMALL in scripts/prepare-assets.mjs):
// how many of them make one CSS pixel at the largest size the photo is shown at.
const DENSER = {
  "case-black": 2, "case-yellow": 2, "case-beige": 2,
  "keychain-engr": 2, "keychain-hardhat": 2, "formula-booklet": 2, "formula-page": 2,
  "light-pad": 2, "labs-chess": 2, "labs-prints": 2,
};
export const largestWidth = (name) => Math.round(asset(name).width / (DENSER[name] ?? 1));

export const ratio = (name) => asset(name).width / asset(name).height;
