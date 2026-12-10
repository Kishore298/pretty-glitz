const express = require('express');
const router = express.Router();
const { loginAdmin } = require('../controllers/adminAuthController');
const { adminLoginLimiter } = require('../middleware/securityMiddleware');

router.post('/login', adminLoginLimiter, loginAdmin);

module.exports = router;
