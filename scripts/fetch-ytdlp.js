const fs = require('fs');
const path = require('path');
const https = require('https');

const BIN_DIR = path.join(__dirname, '..', 'bin');
const TARGET_PATH = path.join(BIN_DIR, 'yt-dlp.exe');
const DOWNLOAD_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

function downloadFile(url, dest, maxRedirects = 8) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) {
      return reject(new Error('Too many redirects while downloading yt-dlp.exe'));
    }

    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'RetroTube-Deck/1.0'
        }
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(downloadFile(res.headers.location, dest, maxRedirects - 1));
        }

        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Failed to download yt-dlp.exe (HTTP ${res.statusCode})`));
        }

        const totalBytes = parseInt(res.headers['content-length'] || '0', 10);
        let downloaded = 0;
        let lastPercent = -1;

        const tmpPath = `${dest}.tmp`;
        const file = fs.createWriteStream(tmpPath);

        res.on('data', (chunk) => {
          downloaded += chunk.length;
          if (totalBytes > 0) {
            const pct = Math.floor((downloaded / totalBytes) * 100);
            if (pct >= lastPercent + 10) {
              lastPercent = pct;
              process.stdout.write(`  Downloading yt-dlp.exe... ${pct}%\r`);
            }
          }
        });

        res.pipe(file);

        file.on('finish', () => {
          file.close(() => {
            try {
              if (fs.existsSync(dest)) fs.unlinkSync(dest);
              fs.renameSync(tmpPath, dest);
              console.log('  Downloaded yt-dlp.exe successfully.   ');
              resolve(dest);
            } catch (err) {
              reject(err);
            }
          });
        });

        file.on('error', (err) => {
          file.close(() => {
            if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
            reject(err);
          });
        });
      }
    );

    req.on('error', reject);
    req.setTimeout(60000, () => {
      req.destroy(new Error('Timed out downloading yt-dlp.exe'));
    });
  });
}

async function main() {
  const force = process.argv.includes('--force');
  fs.mkdirSync(BIN_DIR, { recursive: true });

  if (!force && fs.existsSync(TARGET_PATH)) {
    const stat = fs.statSync(TARGET_PATH);
    if (stat.size > 1024 * 1024) {
      console.log(`[RetroTube] yt-dlp.exe already present (${(stat.size / 1024 / 1024).toFixed(1)} MB).`);
      return;
    }
  }

  console.log('[RetroTube] Fetching latest official yt-dlp.exe binary...');
  try {
    await downloadFile(DOWNLOAD_URL, TARGET_PATH);
  } catch (err) {
    console.error(`[RetroTube] Warning: Could not download yt-dlp.exe: ${err.message}`);
    console.error('[RetroTube] You can retry later via: npm run fetch-engine');
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { downloadFile, TARGET_PATH, DOWNLOAD_URL };
