// Most claims here come from the brand posters and promo video. The booklet bios and CALQ photo captions were written during the redesign and need the owner to confirm them.

export const description =
  "Tools for engineering students in the Philippines: calculators, formula sheets, printing and 3D printing. Home of CALQ, Vertex Prints and ENGR. Labs.";

export const sections = [
  { id: "home", label: "Home", short: "Home" },
  { id: "about", label: "About", short: "About" },
  { id: "tools", label: "Study tools", short: "Tools" },
  { id: "calculators", label: "Calculators", short: "Shop" },
  { id: "calq", label: "CALQ", short: "CALQ" },
  { id: "prints", label: "Vertex Prints", short: "Print" },
  { id: "labs", label: "ENGR. Labs", short: "Labs" },
  { id: "faq", label: "FAQ", short: "FAQ" },
  { id: "contact", label: "Contact", short: "Contact" },
];

// One scene per photo in the CALQ showcase. `stage` is the colour behind the photo.
export const calqShowcase = [
  {
    image: "calq-black-angle",
    alt: "CALQ EG-991EX in black, lying at an angle",
    cutout: true,
    stage: "#FFBC54",
    title: "CALQ in Black",
    text: "Our own scientific calculator brand. Complete functions and competitive speed at a student-friendly price.",
    facts: [["Model", "EG-991EX"], ["Colour", "Black"]],
  },
  {
    image: "calq-pink-angle",
    alt: "CALQ EG-991EX in pink, lying at an angle",
    cutout: true,
    stage: "#F2DADD",
    title: "CALQ in Pink",
    text: "The same calculator, with every mode ready for your next prelim.",
    facts: [["Model", "EG-991EX"], ["Modes", "Matrix, integral, complex, statistics, equations"]],
  },
  {
    image: "calq-closeup",
    alt: "Close view of the black and pink CALQ keypads",
    cutout: false,
    stage: "#ECECEA",
    title: "Up Close",
    text: "Two colours, key for key. Pick the one that belongs on your desk.",
    facts: [["Colours", "Black and pink"], ["Price", "Made for a student budget"]],
  },
];

export const calculators = [
  { name: "Casio 570ES Plus 2nd Edition", image: "casio-570es", facts: ["417 functions", "1 year warranty", "Pink, black and blue", "Free Gdrive of engineering resources"] },
  { name: "Casio fx-991CW", image: "casio-991cw", facts: ["540+ functions", "1 year warranty", "Solar and battery powered", "Free Gdrive of engineering resources"] },
  { name: "Canon F-789SGA", image: "canon-789", facts: ["605 functions", "6 months warranty", "Allowed by PRC with transparent casing", "Free printed formula sheets"] },
  { name: "Canon F-789SGA II", image: "canon-789-ii", facts: ["605 functions", "6 months warranty", "PRC approval pending", "Free printed formula sheets"] },
  { name: "Canon F-989X", image: "canon-989x", facts: ["700+ functions", "6 months warranty", "Free printed formula sheets", "Free Gdrive of engineering resources"] },
  { name: "Karce KC-S991", image: "karce-s991", facts: ["417 functions", "1 year warranty", "PRC approved", "Comes with a book"] },
  { name: "CALQ EG-991EX", image: "calq-black", facts: ["Our own brand", "Black or pink", "Cases in black, yellow and beige", "Not on the PRC list yet"] },
];

export const caseColours = [
  { name: "Charcoal black", image: "case-black" },
  { name: "Sunny yellow", image: "case-yellow" },
  { name: "Oat beige", image: "case-beige" },
];

export const calqSold = { label: "Calculators sold", count: 10000 };
/** The rest of the proof strip, beside the count. */
export const proofs = ["Since 2021", "45K Facebook followers", "4 brands, 1 family"];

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

const social = (facebook, instagram) => [
  { label: "Facebook", url: `https://www.facebook.com/${facebook}` },
  { label: "Instagram", url: `https://www.instagram.com/${instagram}/` },
];

// Vertex Prints: shown in the print section, on its contact card and in the data search engines read.
export const shopEmail = "vertexprintingshop@gmail.com";
export const shopHours = [
  { days: "Monday to Saturday", short: "Mon to Sat", time: "6:00 AM to 6:00 PM", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], opens: "06:00", closes: "18:00" },
  { days: "Sunday", short: "Sunday", time: "7:00 AM to 7:00 PM", dayOfWeek: "Sunday", opens: "07:00", closes: "19:00" },
];

// One panel each in the Get in Touch booklet. Follower counts are from the Facebook pages on
// 17 Dec 2026 and will need a refresh now and then; the CALQ and Labs lines are their own bios.
export const pages = [
  {
    label: "Main page", name: "Engr. Guides", handle: "@engr.guides", followers: "45K followers on Facebook",
    bio: "Reviewers, formula sheets and study tools for engineering students.",
    avatar: "logo-engr", cover: "formula-booklet", cutout: true, stage: "#FFBC54", links: social("engr.guides", "engr.guides"),
  },
  {
    label: "Calculators", name: "CALQ PH", handle: "@calq.ph", followers: "2.7K followers on Facebook",
    bio: "A Filipino brand for reliable but affordable calculators. Designed by engineers from Engr. Guides.",
    avatar: "logo-calq", cover: "calq-pink-angle", cutout: true, stage: "#F2DADD", links: social("calqph", "calq.ph"),
  },
  {
    label: "Print shop", name: "Vertex Prints Alangilan", handle: "@vertexprintsalangilan", followers: "",
    bio: "Printing and school supplies right outside the BatStateU Alangilan gate.",
    avatar: "logo-vertex", cover: "logo-vertex", cutout: true, stage: "#ECECEA", links: social("vertex.prints.alangilan", "vertexprintsalangilan"),
    hours: shopHours,
    send: [
      { label: shopEmail, url: `mailto:${shopEmail}` },
      { label: "Messenger", url: "https://m.me/vertex.prints.alangilan" },
    ],
  },
  {
    label: "3D printing", name: "ENGR. Labs", handle: "@engr.labs", followers: "281 followers on Facebook",
    bio: "Turning ideas into reality. 3D printing, prototyping and engineering solutions.",
    avatar: "logo-labs", cover: "labs-prints", cutout: false, stage: "#004AF5", links: social("engr.labs3d", "engr.labs"),
  },
  {
    label: "Shop online", name: "Shop with Us", handle: "Shopee and TikTok Shop", followers: "",
    bio: "Calculators and study tools on Shopee and TikTok Shop.",
    avatar: "logo-engr", cover: "calq-black-angle", cutout: true, stage: "#FFBC54",
    links: [
      { label: "Shopee", url: "https://shopee.ph/engr.guides" },
      { label: "TikTok Shop", url: "https://vt.tiktok.com/ZS95ce7pjkQJ5-B5ajq/" },
    ],
  },
];

// The two buttons in the free resources section. There is no public Gdrive or video link yet, so
// both open the Engr. Guides Facebook page. Put the real addresses here when there are some.
const facebookPage = pages[0].links[0].url;
export const freeLinks = [
  { label: "Open the Gdrive", brand: "Google Drive", url: facebookPage },
  { label: "Watch tutorials", brand: "YouTube", url: facebookPage },
];

export const mapUrl =
  "https://www.google.com/maps/place/VERTEX+PRINT/@13.7853689,121.0732057,51m/data=!3m1!1e3!4m6!3m5!1s0x33bd0f00381b4d19:0xdbd388524a179096!8m2!3d13.7853933!4d121.0733981!16s%2Fg%2F11p1sb6c04";
