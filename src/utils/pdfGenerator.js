const puppeteer = require("puppeteer");

const generatePdf = async (htmlContent) => {
    let browser;

    try {
        console.log("========== Puppeteer ==========");
        console.log("Platform:", process.platform);
        console.log("Executable:", "/usr/bin/google-chrome");
        console.log("===============================");

        browser = await puppeteer.launch({
            executablePath: "/usr/bin/google-chrome",
            headless: true,

            args: [
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--no-zygote",
                "--single-process",
                "--disable-features=site-per-process",
                "--font-render-hinting=none",
                "--disable-background-networking",
                "--disable-default-apps",
                "--disable-sync",
                "--metrics-recording-only",
                "--mute-audio",
                "--no-first-run",
                "--no-default-browser-check"
            ],

            timeout: 30000
        });

        const page = await browser.newPage();

        await page.setViewport({
            width: 1280,
            height: 720
        });

        await page.setContent(htmlContent, {
            waitUntil: "load",
            timeout: 30000
        });

        await page.emulateMediaType("screen");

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