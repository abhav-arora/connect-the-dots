const express = require('express');
const router  = express.Router();

router.get('/health', (req, res) => {
    res.json({
        status:   'ok',
        instance: process.env.HOSTNAME || 'unknown',   // different per replica — confirms LB is working
        ts:       Date.now(),
    });
});

module.exports = router;
