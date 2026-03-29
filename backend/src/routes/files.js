const express = require('express');
const multer = require('multer');
const { Client } = require('minio');
const fs = require('fs');
const path = require('path');
const router = express.Router();

// MinIO client configuration
const minioClient = new Client({
    endPoint: process.env.MINIO_ENDPOINT || 'minio',
    port: parseInt(process.env.MINIO_PORT || '9000'),
    useSSL: false,
    accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
    secretKey: process.env.MINIO_SECRET_KEY || 'minioadmin',
});

const BUCKET = process.env.MINIO_BUCKET || 'ctd-files';

// Ensure bucket exists on startup
async function ensureBucket() {
    try {
        const exists = await minioClient.bucketExists(BUCKET);
        if (!exists) {
            await minioClient.makeBucket(BUCKET, 'us-east-1');
            console.log(`Created MinIO bucket: ${BUCKET}`);
        } else {
            console.log(`MinIO bucket exists: ${BUCKET}`);
        }
    } catch (err) {
        console.error('MinIO bucket setup error:', err.message);
    }
}
ensureBucket();

// Use memory storage so we can pipe buffer directly to MinIO
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

// POST /api/upload-file
router.post('/upload-file', upload.single('file'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded. Use field name "file".' });
        }
        const { originalname, buffer, mimetype, size } = req.file;
        await minioClient.putObject(BUCKET, originalname, buffer, size, { 'Content-Type': mimetype });
        const fileUrl = `/storage/${BUCKET}/${originalname}`;
        res.status(201).json({
            filename: originalname,
            size,
            mimetype,
            url: fileUrl,
        });
    } catch (err) {
        next(err);
    }
});

// GET /api/get-file?filename=<name>
router.get('/get-file', async (req, res, next) => {
    try {
        const { filename } = req.query;
        if (!filename) {
            return res.status(400).json({ error: 'Query param "filename" is required' });
        }

        // Get object stat for Content-Type header
        let stat;
        try {
            stat = await minioClient.statObject(BUCKET, filename);
        } catch {
            return res.status(404).json({ error: `File "${filename}" not found` });
        }

        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', stat.metaData?.['content-type'] || 'application/octet-stream');

        const stream = await minioClient.getObject(BUCKET, filename);
        stream.pipe(res);
    } catch (err) {
        next(err);
    }
});

// POST /api/download-to-disk
// Downloads a file from MinIO directly to a local 'downloads' folder mapped to the host
router.post('/download-to-disk', express.json(), async (req, res, next) => {
    try {
        const { filename } = req.body;
        if (!filename) {
            return res.status(400).json({ error: 'Body param "filename" is required' });
        }

        const downloadDir = path.join(__dirname, '../../downloads');
        if (!fs.existsSync(downloadDir)) {
            fs.mkdirSync(downloadDir, { recursive: true });
        }

        // Generate a unique filename to prevent race conditions during high-concurrency downloads
        // where multiple requests would otherwise write to the exact same .part file and clobber each other.
        const uniqueId = Math.random().toString(36).substring(2, 9);
        const uniqueFilename = `${uniqueId}-${filename}`;
        const filePath = path.join(downloadDir, uniqueFilename);

        // Verify object exists first
        try {
            await minioClient.statObject(BUCKET, filename);
        } catch {
            return res.status(404).json({ error: `File "${filename}" not found in storage` });
        }

        // Save directly to the mounted volume
        await minioClient.fGetObject(BUCKET, filename, filePath);

        res.json({
            success: true,
            message: `File stored in ctd/downloads/${uniqueFilename}`
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
