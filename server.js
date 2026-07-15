const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'bookstore_super_secret_key_2026';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

// Middleware - ORDER MATTERS!
app.use(cors({
    origin: '*', // Allow all origins for testing
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Helmet with relaxed settings for development
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100
});
app.use('/api/', limiter);

// Paths
const ORDERS_FILE = path.join(__dirname, 'orders.json');

// Initialize orders file with history structure
function initializeOrdersFile() {
    if (!fs.existsSync(ORDERS_FILE)) {
        const defaultOrders = {
            'ORD-123': {
                history: [
                    { timestamp: new Date(Date.now() - 86400000 * 3).toISOString(), status: '✅ Order confirmed and payment received' },
                    { timestamp: new Date(Date.now() - 86400000 * 2).toISOString(), status: '📦 Order packed and ready for dispatch' },
                    { timestamp: new Date(Date.now() - 86400000 * 1).toISOString(), status: '🚚 Your order has been dispatched by the seller' }
                ],
                currentStatus: '🚚 Your order has been dispatched by the seller',
                product: 'Business Mastery',
                price: 800,
                created: new Date(Date.now() - 86400000 * 3).toISOString()
            },
            'ORD-456': {
                history: [
                    { timestamp: new Date(Date.now() - 86400000 * 2).toISOString(), status: '✅ Order confirmed and payment received' },
                    { timestamp: new Date(Date.now() - 86400000 * 1).toISOString(), status: '📦 Order packed and ready for dispatch' },
                    { timestamp: new Date(Date.now() - 3600000 * 6).toISOString(), status: '📍 Order arrived at Eldoret station. Please pick up by calling 012345' }
                ],
                currentStatus: '📍 Order arrived at Eldoret station. Please pick up by calling 012345',
                product: 'Modern Coding',
                price: 1200,
                created: new Date(Date.now() - 86400000 * 2).toISOString()
            },
            'ORD-789': {
                history: [
                    { timestamp: new Date(Date.now() - 86400000 * 1).toISOString(), status: '✅ Order confirmed and payment received' },
                    { timestamp: new Date(Date.now() - 3600000 * 12).toISOString(), status: '📦 Order packed and ready for dispatch' },
                    { timestamp: new Date(Date.now() - 3600000 * 6).toISOString(), status: '🚚 Your package is currently in transit' },
                    { timestamp: new Date(Date.now() - 3600000 * 2).toISOString(), status: '🔄 Package arrived at sorting center - Nairobi' }
                ],
                currentStatus: '🔄 Package arrived at sorting center - Nairobi',
                product: 'Cyber Security Basics',
                price: 950,
                created: new Date(Date.now() - 86400000 * 1).toISOString()
            },
            'ORD-999': {
                history: [
                    { timestamp: new Date(Date.now() - 3600000 * 5).toISOString(), status: '✅ Order confirmed and payment received' },
                    { timestamp: new Date(Date.now() - 3600000 * 3).toISOString(), status: '📦 Order packed and ready for dispatch' },
                    { timestamp: new Date(Date.now() - 3600000 * 1).toISOString(), status: '🚚 Your order is on the way to Eldoret' }
                ],
                currentStatus: '🚚 Your order is on the way to Eldoret',
                product: 'Premium Package',
                price: 1500,
                created: new Date(Date.now() - 3600000 * 5).toISOString()
            }
        };
        fs.writeFileSync(ORDERS_FILE, JSON.stringify(defaultOrders, null, 2));
        console.log('✅ Created orders.json with history structure');
    }
}
initializeOrdersFile();

// Helper: Read orders
function readOrders() {
    try {
        const data = fs.readFileSync(ORDERS_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        console.error('Error reading orders:', error);
        return {};
    }
}

// Helper: Write orders
function writeOrders(orders) {
    try {
        fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
        return true;
    } catch (error) {
        console.error('Error writing orders:', error);
        return false;
    }
}

// ---------- ROUTES ----------

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Get public order by code - returns full history
app.get('/api/order/:code', (req, res) => {
    try {
        const orders = readOrders();
        const code = req.params.code;
        
        if (orders[code]) {
            res.json({ 
                exists: true, 
                order: orders[code],
                history: orders[code].history || [],
                currentStatus: orders[code].currentStatus || 'Status not available'
            });
        } else {
            res.json({ 
                exists: false, 
                message: 'Order not found. Please check your code or wait for admin update.'
            });
        }
    } catch (error) {
        console.error('Error fetching order:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get all orders (protected)
app.get('/api/orders', authenticateToken, (req, res) => {
    try {
        const orders = readOrders();
        res.json(orders);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Create new order with history
app.post('/api/order', (req, res) => {
    try {
        const { code, product, price, status } = req.body;
        
        if (!code || !product) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        const orders = readOrders();
        
        if (orders[code]) {
            return res.status(409).json({ error: 'Order code already exists' });
        }
        
        const now = new Date().toISOString();
        const initialStatus = status || '✅ Payment received, processing order...';
        
        orders[code] = {
            history: [
                { timestamp: now, status: initialStatus }
            ],
            currentStatus: initialStatus,
            product: product,
            price: price || 0,
            created: now
        };
        
        if (writeOrders(orders)) {
            res.json({ 
                success: true, 
                message: 'Order created successfully',
                code: code,
                order: orders[code]
            });
        } else {
            res.status(500).json({ error: 'Failed to save order' });
        }
    } catch (error) {
        console.error('Error creating order:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update order - APPENDS to history instead of overwriting
app.post('/api/update', authenticateToken, (req, res) => {
    try {
        const { code, status } = req.body;
        
        if (!code || !status) {
            return res.status(400).json({ error: 'Code and status are required' });
        }
        
        const orders = readOrders();
        
        if (!orders[code]) {
            return res.status(404).json({ error: 'Order not found' });
        }
        
        // Add new status to history
        const now = new Date().toISOString();
        const newEntry = { timestamp: now, status: status };
        
        // Initialize history if it doesn't exist
        if (!orders[code].history) {
            orders[code].history = [];
        }
        
        // Add to history
        orders[code].history.push(newEntry);
        
        // Update current status
        orders[code].currentStatus = status;
        
        if (writeOrders(orders)) {
            res.json({ 
                success: true, 
                message: `Order ${code} updated successfully`,
                newStatus: status,
                history: orders[code].history,
                timestamp: now
            });
        } else {
            res.status(500).json({ error: 'Failed to update order' });
        }
    } catch (error) {
        console.error('Error updating order:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Admin login
app.post('/api/login', (req, res) => {
    try {
        const { password } = req.body;
        console.log('Login attempt received'); // Debug log
        
        if (!password) {
            return res.status(400).json({ error: 'Password required' });
        }
        
        if (password === ADMIN_PASSWORD) {
            const token = jwt.sign(
                { role: 'admin', timestamp: Date.now() },
                JWT_SECRET,
                { expiresIn: '24h' }
            );
            
            console.log('✅ Login successful');
            res.json({ 
                success: true, 
                token: token,
                message: 'Login successful'
            });
        } else {
            console.log('❌ Invalid password attempt');
            res.status(401).json({ 
                success: false, 
                error: 'Invalid password' 
            });
        }
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Server error during login: ' + error.message });
    }
});

// Middleware to verify JWT
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ error: 'Access denied. No token provided.' });
    }
    
    try {
        const user = jwt.verify(token, JWT_SECRET);
        req.user = user;
        next();
    } catch (error) {
        console.error('Token verification error:', error);
        return res.status(403).json({ error: 'Invalid or expired token' });
    }
}

// Serve the main HTML file
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Something went wrong on the server: ' + err.message });
});

// Start server
app.listen(PORT, () => {
    console.log(`\n🚀 BookStore Pro server running on http://localhost:${PORT}`);
    console.log(`📁 Orders stored in: ${ORDERS_FILE}`);
    console.log(`🔐 Admin password: ${ADMIN_PASSWORD}`);
    console.log(`📊 Server ready to accept requests\n`);
    console.log('💡 To access admin:');
    console.log('   1. Click the tiny gear icon bottom-right');
    console.log('   2. Enter secret code: ###OUTOFPLACE@');
    console.log('   3. Enter admin password: admin123\n');
});

