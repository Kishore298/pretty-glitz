const express = require('express');
const router = express.Router();
const {
  createProduct,
  getProducts,
  getProductById,
  getProductOgHtml,
  getProductOgImage,
  updateProduct,
  deleteProduct,
  reorderProducts,
} = require('../controllers/productController');
const { protectAdmin } = require('../middleware/authMiddleware');

router.route('/')
  .post(protectAdmin, createProduct)
  .get(getProducts);

router.get('/og/:id', getProductOgHtml);
router.get('/og-image/:id', getProductOgImage);

router.route('/reorder')
  .put(protectAdmin, reorderProducts);

router.route('/:id')
  .get(getProductById)
  .put(protectAdmin, updateProduct)
  .delete(protectAdmin, deleteProduct);

module.exports = router;
