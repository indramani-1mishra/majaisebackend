const puppeteer = require("puppeteer");
const fs = require("fs");

const generatePdf = async (htmlContent) => {
    let browser;

    try {
        const launchOptions = {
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

        // Use custom executable path if provided
        if (process.env.PUPPETEER_EXECUTABLE_PATH) {
            launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
        }
        // Otherwise detect installed browser
        else if (process.platform !== "win32") {
            if (fs.existsSync("/usr/bin/google-chrome")) {
                launchOptions.executablePath = "/usr/bin/google-chrome";
            } else if (fs.existsSync("/usr/bin/chromium-browser")) {
                launchOptions.executablePath = "/usr/bin/chromium-browser";
            } else if (fs.existsSync("/usr/bin/chromium")) {
                launchOptions.executablePath = "/usr/bin/chromium";
            }
        }

        console.log("========== Puppeteer ==========");
        console.log("Platform:", process.platform);
        console.log("Executable:", launchOptions.executablePath || "Bundled Chromium");
        console.log("===============================");

        browser = await puppeteer.launch(launchOptions);

        let page = await browser.newPage();

        await page.setViewport({
            width: 1280,
            height: 720
        });

        // Set content with a robust retry mechanism to handle potential "frame detached" or crash errors
        let setContentSuccess = false;
        let lastError;
        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                await page.setContent(htmlContent, {
                    waitUntil: ["domcontentloaded", "load"],
                    timeout: 20000 // 20s timeout per attempt
                });
                setContentSuccess = true;
                break;
            } catch (err) {
                console.error(`========== Puppeteer setContent attempt ${attempt} failed ==========`);
                console.error(err.message);
                lastError = err;
                if (attempt < 3) {
                    try {
                        await page.close().catch(() => {});
                    } catch (e) {}
                    page = await browser.newPage();
                    await page.setViewport({
                        width: 1280,
                        height: 720
                    });
                    // Brief delay before retrying
                    await new Promise(resolve => setTimeout(resolve, 500));
                }
            }
        }

        if (!setContentSuccess) {
            throw lastError || new Error("Failed to set content after 3 attempts");
        }

        const pdfBuffer = await page.pdf({
            format: "A4",
            printBackground: true,
            preferCSSPageSize: true
        });

        return pdfBuffer;
    } catch (error) {
        console.error("========== Puppeteer Error ==========");
        console.error(error);
        console.error(error.stack);
        console.error("====================================");
        throw error;
    } finally {
        if (browser) {
            await browser.close().catch(() => { });
        }
    }
};

module.exports = {
    generatePdf
};