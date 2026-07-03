const puppeteer = require("puppeteer");
const fs = require("fs");

const generatePdf = async (htmlContent) => {
    try {
        const launchOptions = {
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
        };

        // 1. Check if a custom path is specified in environment variables
        if (process.env.PUPPETEER_EXECUTABLE_PATH) {
            launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
        } 
        // 2. Otherwise, check common Linux paths only if they exist on disk
        else if (process.platform !== 'win32') {
            if (fs.existsSync('/usr/bin/google-chrome')) {
                launchOptions.executablePath = '/usr/bin/google-chrome';
            } else if (fs.existsSync('/usr/bin/chromium-browser')) {
                launchOptions.executablePath = '/usr/bin/chromium-browser';
            }
            // If neither exists, let Puppeteer fall back to its bundled browser version
        }

        const browser = await puppeteer.launch(launchOptions);
        const page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
        const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true });
        await browser.close();
        return pdfBuffer;
    } catch (error) {
        console.error(" Failed to generate PDF:", error);
        throw error;
    }
};

module.exports = {
    generatePdf
};

