// Every claim here comes from the brand's own posters and promo video.
// Add real page links to `url` below and they become links on the site.

export const description =
  "Engr. Guides supplies engineering students near BatStateU Alangilan: CALQ and branded scientific calculators, formula sheets, light pads, piso printing and 3D printing.";

export const sections = [
  { id: "home", label: "Home", short: "Home" },
  { id: "calq", label: "CALQ", short: "CALQ" },
  { id: "calculators", label: "Calculators", short: "Shop" },
  { id: "tools", label: "Study tools", short: "Tools" },
  { id: "prints", label: "Vertex Prints", short: "Print" },
  { id: "labs", label: "Engr. Labs", short: "Labs" },
  { id: "contact", label: "Contact", short: "Contact" },
];

// The opening of the promo video: the clock on the morning of the exam.
export const story = {
  time: "5:47",
  line: "Statics prelim at 7:00. Prelims in 73 minutes.",
};

export const nightBefore = [
  { item: "Reviewer", problem: "Not printed", fix: "Piso print at Vertex" },
  { item: "Calculator", problem: "Borrowed", fix: "One of your own" },
  { item: "Plate", problem: "40% done", fix: "Light pad on the desk" },
  { item: "Sleep", problem: "3 hrs", fix: "Still on you" },
];

export const calqSpecs = [
  ["Model", "EG-991EX"],
  ["Modes", "Matrix, integral, complex, statistics, equations"],
  ["Colours", "Black and pink"],
  ["Price", "Made for a student budget"],
];

export const calculators = [
  { name: "Casio 570ES Plus 2nd ed", image: "casio-570es", facts: ["417 functions", "1 year warranty", "Pink, black and blue", "Free Gdrive of engineering resources"] },
  { name: "Casio fx-991CW", image: "casio-991cw", facts: ["540+ functions", "1 year warranty", "Solar and battery powered", "Free Gdrive of engineering resources"] },
  { name: "Canon F-789SGA", image: "canon-789", facts: ["605 functions", "6 months warranty", "PRC approved", "Free printed formula sheets"] },
  { name: "Canon F-789SGA II", image: "canon-789-ii", facts: ["605 functions", "6 months warranty", "PRC approval pending", "Free printed formula sheets"] },
  { name: "Canon F-989X", image: "canon-989x", facts: ["700+ functions", "6 months warranty", "Free printed formula sheets", "Free Gdrive of engineering resources"] },
  { name: "Karce KC-S991", image: "karce-s991", facts: ["417 functions", "1 year warranty", "PRC approved", "Comes with a book"] },
];

export const caseColours = [
  { name: "Charcoal black", image: "case-black" },
  // The pink poster's heading overlaps the case, so there is no whole photo of it yet.
  { name: "Pink clay" },
  { name: "Sunny yellow", image: "case-yellow" },
  { name: "Oat beige", image: "case-beige" },
];

export const calqSold = { label: "Calculators sold", count: 10000 };

export const keychains = [
  { image: "keychain-engr", alt: "Black and pink ENGR. keychains held with a set of keys", text: "ENGR. keychain, lightweight and durable" },
  { image: "keychain-hardhat", alt: "Peach and white hard hat keychains", text: "Hard hat keychain in glossy silk" },
];
export const alsoKeychain = "Canon KC-30 calculator keychain";

export const freeStuff = [
  ["Tutorial videos", "Calculator techniques"],
  ["Gdrive", "Caltech files and engineering resources"],
  ["Books", "Engineering references"],
  ["Practice", "Solved problem sets"],
];

// The roles come from each brand's own section on this page; the parent brand has none. The heights give the
// stacked marks and the wide wordmarks a similar weight when they sit in one row.
export const family = [
  { logo: "engr", label: "Engineer Guides", does: "", height: 88 },
  { logo: "calq", label: "CALQ", does: "Calculators", height: 56 },
  { logo: "vertex", label: "Vertex Prints", does: "Print, copy, supplies", height: 64 },
  { logo: "labs", label: "Engineer Labs", does: "3D prints", height: 88 },
];

export const pages = [
  { label: "Main page", name: "Engr. Guides", url: "" },
  { label: "Calculators", name: "CALQ PH", url: "" },
  { label: "Print shop", name: "Vertex Prints Alangilan", url: "" },
  { label: "3D printing", name: "ENGR. Labs", url: "" },
];

export const mapUrl =
  "https://www.google.com/maps/search/?api=1&query=Batangas+State+University+Alangilan";
