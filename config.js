// Configuration file for enabling/disabling features
module.exports = {
    // Feature toggles
    features: {
        addressGenerator: true,  // Set to false to disable address generator
        email: true,            // Set to false to disable email service
        totp: true,            // Set to false to disable TOTP service
        passwordGenerator: true // Set to false to disable password generator
    },
    
    // Port configurations
    ports: {
        main: parseInt(process.env.PORT || '3005', 10),           // Main portal port
        addressGenerator: 3002, // Internal port for address generator (not exposed)
        email: 3001,           // Internal port for email service (not exposed)  
        totp: 3003            // Internal port for TOTP service (not exposed)
    },
    
    // Email service settings
    email: {
        maxEmailsPerAddress: 50,        // Hard safety cap; autoPurgeAtInboxCount controls full purge threshold
        autoPurgeAtInboxCount: parseInt(process.env.INBOX_AUTO_PURGE_LIMIT || '15', 10), // Purge all messages per inbox after this count
        maxAttachmentSize: 5 * 1024 * 1024, // Reduced to 5MB from 10MB
        cleanupInterval: 30 * 60 * 1000,    // Cleanup every 30 minutes (was 1 hour)
        maxStorageSize: 100 * 1024 * 1024,  // Max 100MB total storage
        enablePersistentStorage: true,       // Enable file-based storage instead of RAM
        smtpPort: parseInt(process.env.SMTP_PORT || '25', 10) // SMTP listener port
    },
    
    // Address generator settings
    addressGenerator: {
        apiKey: '173e7d33f0ca48eba2e53df922fb23df', // Your Geoapify API key
        maxRetries: 10  // Maximum retries for finding valid address
    },
    
    // TOTP settings
    totp: {
        maxTokenFileSize: 500 * 1024, // 500KB max file size (was 1MB)
        enableTokenLogging: true       // Enable token logging
    },
    
    // Password Generator settings
    passwordGenerator: {
        defaultLength: 12,        // Default password length
        minLength: 4,             // Minimum password length
        maxLength: 128            // Maximum password length
    },
    
    // Private features settings
    private: {
        password: "admin123",          // Password for accessing private features
        enablePrivateFeatures: true,  // Enable private features functionality
        
        // Configure which buttons should be private (hidden by default)
        privateButtons: {
            alibabaSignUp: true,       // Alibaba Cloud Sign Up
            outlookLogin: true,        // Outlook Login
            orderList: true,           // Order List
            totpExternal: true,        // TOTP (External)
            ecs: true,                 // ECS
            
            // You can add custom buttons here
            // customButton1: true,
            // customButton2: false,
        }
    },
    
    // Custom external links (optional)
    customLinks: {
        // Add your own custom buttons here
        // Example:
        // myCustomButton: {
        //     text: "My Custom Service",
        //     url: "https://example.com",
        //     isPrivate: false  // Set to true to make it private, false for public
        // }
        othersProductButton: {
            text: "My Store",
            url: "https://algoritmaku.com",
            isPrivate: false
        }
    }
,

    // Database settings
    database: {
        host: process.env.DB_HOST || '127.0.0.1',
        port: parseInt(process.env.DB_PORT || '3306', 10),
        user: process.env.DB_USER || 'mailtemp_user',
        password: process.env.DB_PASSWORD || 'MailtempDB2026',
        name: process.env.DB_NAME || 'mailtemp_app',
        poolLimit: parseInt(process.env.DB_POOL_LIMIT || '5', 10)
    },

    // Auth settings
    auth: {
        cookieName: process.env.AUTH_COOKIE_NAME || 'mailtemp_session',
        secret: process.env.AUTH_SECRET || 'mailtemp-change-this-secret-2026',
        sessionMaxAgeMs: parseInt(process.env.AUTH_SESSION_MAX_AGE_MS || String(7 * 24 * 60 * 60 * 1000), 10)
    },

    // Admin settings
    admin: {
        email: process.env.ADMIN_EMAIL || 'admin@mailtemp.tech',
        password: process.env.ADMIN_PASSWORD || 'ChangeAdmin123!',
        cookieName: process.env.ADMIN_COOKIE_NAME || 'mailtemp_admin',
        secret: process.env.ADMIN_SECRET || 'mailtemp-admin-secret-2026',
        sessionMaxAgeMs: parseInt(process.env.ADMIN_SESSION_MAX_AGE_MS || String(7 * 24 * 60 * 60 * 1000), 10)
    }

};
