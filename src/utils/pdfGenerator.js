const puppeteer = require("puppeteer");
const fs = require("fs");

const generatePdf = async (htmlContent) => {
    let browser;
    let lastError;

    // Define launch options template
    const baseLaunchOptions = {
        headless: true,
        args: [
            "--no-sandbox",
            "--disable-setuid-sandbox",
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--disable-software-rasterizer",
            "--disable-extensions",
            "--disable-background-networking",
            "--disable-sync",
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
                waitUntil: ["domcontentloaded", "load"],
                timeout: 20000 // 20 seconds timeout
            });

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