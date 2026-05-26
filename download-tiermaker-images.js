const fs = require("fs");
const path = require("path");

const data = require("./games.json"); // масив

const outputDir = path.join(__dirname, "pictures");

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

async function downloadImage(url, filename) {
  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    fs.writeFileSync(path.join(outputDir, filename), buffer);

    console.log(`✓ ${filename}`);
  } catch (err) {
    console.error(`✗ ${filename}:`, err.message);
  }
}

async function main() {
  const items = data.slice(1); // перший елемент — назва списку

  for (const item of items) {
    const ext = path.extname(new URL(item.src).pathname) || ".png";
    const filename = `${item.id}${ext}`;

    await downloadImage(item.src, filename);
  }

  console.log("Done");
}

main();
