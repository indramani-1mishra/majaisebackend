const puppeteer = require("puppeteer");
const fs = require("fs");
const path = require("path");

const generatePdf = async (htmlContent) => {
    let browser;
    let lastError;

    // Define launch options template optimized for low-memory environments (t3.micro)
    const baseLaunchOptions = {
        headless: true,
        args: [
            "--no-sandbox",
            "--disable-setuid-sandbox",
            "--disable-dev-shm-usage", // Prevents memory crash on low shared memory (/dev/shm)
            "--disable-gpu",
            "--no-zygote", // Bypasses the 'Zygote could not fork' error
            "--disable-features=site-per-process", // Memory saving feature
            "--font-render-hinting=none",
            "--disable-background-networking",
            "--disable-default-apps",
            "--disable-sync",
            "--metrics-recording-only",
            "--mute-audio",
            "--no-first-run",
            "--no-default-browser-check"
        ]
    };

    // Determine fallback executable paths if not Windows
    const pathsToTry = [];
    
    // 1. If environment variable is set, prioritize it
    if (process.env.PUPPETEER_EXECUTABLE_PATH) {
        pathsToTry.push(process.env.PUPPETEER_EXECUTABLE_PATH);
    } else {
        // 2. Try default bundled browser (undefined path)
        pathsToTry.push(undefined);
        
        // 3. Fallback to system-installed browsers on Linux
        if (process.platform !== "win32") {
            if (fs.existsSync("/usr/bin/google-chrome")) {
                pathsToTry.push("/usr/bin/google-chrome");
            }
            if (fs.existsSync("/usr/bin/chromium-browser")) {
                pathsToTry.push("/usr/bin/chromium-browser");
            }
            if (fs.existsSync("/usr/bin/chromium")) {
                pathsToTry.push("/usr/bin/chromium");
            }
        }
    }

    // Try up to 3 times to launch a browser, set up a page, and print the PDF
    for (let attempt = 1; attempt <= 3; attempt++) {
        const pathIndex = (attempt - 1) % pathsToTry.length;
        const currentPath = pathsToTry[pathIndex];

        const launchOptions = {
            ...baseLaunchOptions,
            userDataDir: path.join(__dirname, `../../.chrome-profile-${attempt}`),
            ...(currentPath ? { executablePath: currentPath } : {})
        };

        try {
            console.log(`========== Puppeteer (Attempt ${attempt}/3) ==========`);
            console.log("Platform:", process.platform);
            console.log("Executable:", launchOptions.executablePath || "Bundled Browser (Default)");
            console.log("==================================================");

            browser = await puppeteer.launch(launchOptions);
            const page = await browser.newPage();

            await page.setViewport({
                width: 1280,
                height: 720
            });

            await page.setContent(htmlContent, {
                waitUntil: "load",
                timeout: 30000 // 30 seconds timeout
            });

            await page.emulateMediaType("screen");

            const pdfBuffer = await page.pdf({
                format: "A4",
                printBackground: true,
                preferCSSPageSize: true
            });

            // Clean up browser instance
            await browser.close().catch(() => {});
            return pdfBuffer;

        } catch (error) {
            console.error(`========== Puppeteer Attempt ${attempt} Failed ==========`);
            console.error("Error Message:", error.message);
            console.error("Stack Trace:", error.stack);
            console.error("=================================================");
            lastError = error;

            if (browser) {
                try {
                    await browser.close().catch(() => {});
                } catch (e) {}
                browser = null;
            }

            if (attempt < 3) {
                // Brief pause before trying again
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }
    }

    throw lastError || new Error("Failed to generate PDF after all attempts");
};

module.exports = {
    generatePdf
};