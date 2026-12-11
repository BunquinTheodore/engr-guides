// Every master in src/assets, looked up by name.
const files = import.meta.glob("../assets/*.png", { eager: true });

export function asset(name) {
  const file = files[`../assets/${name}.png`];
  if (!file) throw new Error(`Unknown image: ${name}`);
  return file.default;
}

export const ratio = (name) => asset(name).width / asset(name).height;
