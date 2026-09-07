const puppeteer = require("puppeteer");
const fs = require("fs");

const generatePdf = async (htmlContent) => {
    let browser;

    try {
        const options = {
            headless: true,
            args: [
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--disable-software-rasterizer",
                "--no-zygote",
                "--disable-features=VizDisplayCompositor",
                "--disable-background-networking",
                "--disable-sync",
                "--disable-extensions",
                "--no-first-run",
                "--no-default-browser-check",
                "--password-store=basic",
                "--use-mock-keychain"
            ]
        };

        const possiblePaths = [
            process.env.PUPPETEER_EXECUTABLE_PATH,
            "/usr/bin/google-chrome-stable",
            "/usr/bin/google-chrome",
            "/usr/bin/chromium-browser",
            "/usr/bin/chromium",
            "/snap/bin/chromium"
        ].filter(Boolean);

        for (const p of possiblePaths) {
            if (fs.existsSync(p)) {
                options.executablePath = p;
                break;
            }
        }

        browser = await puppeteer.launch(options);

        const page = await browser.newPage();

        await page.setViewport({
            width: 1280,
            height: 720
        });

        try {
            await page.setContent(htmlContent, {
                waitUntil: "networkidle0",
                timeout: 30000
            });
        } catch (_) {
            // If external assets take too long to reach networkidle, proceed with loaded DOM
            await page.setContent(htmlContent, {
                waitUntil: "domcontentloaded",
                timeout: 15000
            });
        }

        await page.emulateMediaType("screen");

        const pdf = await page.pdf({
            format: "A4",
            printBackground: true,
            preferCSSPageSize: true
        });

        await browser.close();

        return pdf;

    } catch (err) {

        if (browser) {
            try {
                await browser.close();
            } catch (_) { }
        }

        console.error("========== PUPPETEER ERROR ==========");
        console.error(err);
        console.error("=====================================");

        throw err;
    }
};

module.exports = {
    generatePdf
};