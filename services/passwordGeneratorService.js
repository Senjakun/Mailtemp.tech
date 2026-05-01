const config = require('../config');

function renderToolAdSnippet() {
  return `
    <style>
      .mt-tool-ad-slot{display:none;margin:18px auto 0;max-width:720px;width:100%;text-align:center;overflow:hidden;border-radius:18px;background:rgba(255,255,255,.92);border:1px solid rgba(148,163,184,.24);box-shadow:0 12px 34px rgba(15,23,42,.12);padding:8px;max-height:160px}
      .mt-tool-ad-slot.active{display:block}
      .mt-tool-ad-label{display:block;margin:0 0 6px;color:#94a3b8;font:800 10px/1.2 Inter,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase}
      .mt-tool-ad-slot iframe,.mt-tool-ad-slot img{max-width:100%!important;height:auto!important}.mt-tool-ad-slot iframe{max-height:150px!important}
      @media(max-width:640px){.mt-tool-ad-slot{max-height:124px;margin-top:14px;padding:6px;border-radius:14px}.mt-tool-ad-label{display:none}.mt-tool-ad-slot iframe{max-height:118px!important}}
    </style>
    <div class="mt-tool-ad-slot" id="mtToolAdSlot" aria-label="Advertisement"></div>
    <script>
      (function(){
        function runScripts(box){Array.from(box.querySelectorAll('script')).forEach(function(oldScript){var s=document.createElement('script');Array.from(oldScript.attributes).forEach(function(a){s.setAttribute(a.name,a.value);});s.text=oldScript.text||oldScript.textContent||'';oldScript.parentNode.replaceChild(s,oldScript);});}
        function chooseAdCode(ads){var c=ads.homepage_slot_codes||{};return String(c.tools||c.bottom||c.top||ads.homepage_ad_code||'').trim();}
        fetch('/api/public/ads-config').then(function(r){return r.json();}).then(function(data){var ads=(data&&data.ads_config)||{};if(!ads.ads_enabled||!ads.homepage_ads_enabled)return;var code=chooseAdCode(ads);if(!code)return;var slot=document.getElementById('mtToolAdSlot');if(!slot)return;slot.innerHTML='<span class="mt-tool-ad-label">Advertisement</span>'+code;slot.classList.add('active');runScripts(slot);setTimeout(function(){try{var has=slot.querySelector('iframe,img,[id^="container-"]');if(!has||((has.id||'').indexOf('container-')===0&&!has.children.length)){slot.classList.remove('active');slot.innerHTML='';}}catch(e){}},9000);}).catch(function(){});
      })();
    </script>
  `;
}


// Character sets
const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const lowercase = 'abcdefghijklmnopqrstuvwxyz';
const numbers = '0123456789';
const symbols = '!@#$%^&*()_+-=[]{}|;:,.<>?';

// Generate password function
function generatePassword(length, useUppercase, useLowercase, useNumbers, useSymbols) {
    let charset = '';
    
    if (useUppercase) charset += uppercase;
    if (useLowercase) charset += lowercase;
    if (useNumbers) charset += numbers;
    if (useSymbols) charset += symbols;
    
    if (charset.length === 0) {
        return lowercase; // Default to lowercase if nothing selected
    }
    
    let password = '';
    for (let i = 0; i < length; i++) {
        password += charset.charAt(Math.floor(Math.random() * charset.length));
    }
    
    return password;
}

// Calculate password strength
function calculateStrength(password) {
    let strength = 0;
    let strengthLabel = 'Weak';
    let strengthColor = '#ef4444'; // red
    
    if (password.length >= 8) strength += 1;
    if (password.length >= 12) strength += 1;
    if (password.length >= 16) strength += 1;
    
    if (/[a-z]/.test(password)) strength += 1;
    if (/[A-Z]/.test(password)) strength += 1;
    if (/[0-9]/.test(password)) strength += 1;
    if (/[^a-zA-Z0-9]/.test(password)) strength += 1;
    
    if (strength <= 2) {
        strengthLabel = 'Weak';
        strengthColor = '#ef4444';
    } else if (strength <= 4) {
        strengthLabel = 'Medium';
        strengthColor = '#f59e0b';
    } else if (strength <= 6) {
        strengthLabel = 'Strong';
        strengthColor = '#10b981';
    } else {
        strengthLabel = 'Very Strong';
        strengthColor = '#059669';
    }
    
    return {
        level: strength,
        label: strengthLabel,
        color: strengthColor,
        percentage: Math.min((strength / 7) * 100, 100)
    };
}

function init(app) {
    // Password generator page
    app.get('/passwordGenerator', (req, res) => {
        const defaultLength = config.passwordGenerator.defaultLength;
        const minLength = config.passwordGenerator.minLength;
        const maxLength = config.passwordGenerator.maxLength;
        
        res.send(`
            <!DOCTYPE html>
            <html lang="id">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Password Generator - Zync Hub</title>
                <style>
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                    
                    * {
                        margin: 0;
                        padding: 0;
                        box-sizing: border-box;
                    }
                    
                    html {
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        min-height: 100vh;
                        overflow-x: hidden;
                    }
                    
                    body {
                        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
                        background-attachment: fixed !important;
                        background-size: cover !important;
                        display: flex;
                        flex-direction: column;
                        justify-content: center;
                        align-items: center;
                        min-height: 100vh;
                        width: 100%;
                        margin: 0;
                        padding: 20px;
                        box-sizing: border-box;
                        overflow-x: hidden;
                    }
                    
                    .container {
                        background: rgba(255, 255, 255, 0.95);
                        backdrop-filter: blur(10px);
                        padding: 40px;
                        border-radius: 24px;
                        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                        width: 100%;
                        max-width: 600px;
                        margin: 20px auto;
                        animation: slideUp 0.5s ease-out;
                    }
                    
                    @keyframes slideUp {
                        from {
                            opacity: 0;
                            transform: translateY(30px);
                        }
                        to {
                            opacity: 1;
                            transform: translateY(0);
                        }
                    }
                    
                    h1 {
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        -webkit-background-clip: text;
                        -webkit-text-fill-color: transparent;
                        background-clip: text;
                        text-align: center;
                        margin-bottom: 12px;
                        font-size: 2.2em;
                        font-weight: 700;
                        letter-spacing: -0.5px;
                    }
                    
                    .subtitle {
                        color: #6b7280;
                        text-align: center;
                        font-size: 0.95em;
                        margin-bottom: 30px;
                        font-weight: 500;
                    }
                    
                    .password-display-container {
                        position: relative;
                        margin-bottom: 24px;
                    }
                    
                    .password-display {
                        width: 100%;
                        padding: 18px 60px 18px 18px;
                        border: 2px solid #e5e7eb;
                        border-radius: 16px;
                        font-size: 18px;
                        font-family: 'Inter', monospace;
                        background: linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%);
                        color: #1f2937;
                        font-weight: 600;
                        letter-spacing: 1px;
                        transition: all 0.3s;
                    }
                    
                    .password-display:focus {
                        outline: none;
                        border-color: #667eea;
                        box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
                    }
                    
                    .password-actions {
                        position: absolute;
                        right: 12px;
                        top: 50%;
                        transform: translateY(-50%);
                        display: flex;
                        gap: 8px;
                        align-items: center;
                    }
                    
                    .refresh-btn, .copy-btn {
                        background: transparent;
                        border: none;
                        cursor: pointer;
                        padding: 8px;
                        border-radius: 8px;
                        transition: all 0.3s;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    
                    .refresh-btn:hover, .copy-btn:hover {
                        background: rgba(102, 126, 234, 0.1);
                    }
                    
                    .refresh-icon {
                        width: 20px;
                        height: 20px;
                        color: #6b7280;
                    }
                    
                    .strength-indicator {
                        margin-bottom: 30px;
                    }
                    
                    .strength-bar-container {
                        position: relative;
                        height: 8px;
                        background: #e5e7eb;
                        border-radius: 4px;
                        overflow: hidden;
                        margin-bottom: 8px;
                    }
                    
                    .strength-bar {
                        height: 100%;
                        transition: all 0.3s ease;
                        border-radius: 4px;
                    }
                    
                    .strength-label {
                        display: flex;
                        align-items: center;
                        justify-content: flex-end;
                        gap: 6px;
                        font-weight: 600;
                        font-size: 14px;
                    }
                    
                    .strength-icon {
                        width: 16px;
                        height: 16px;
                    }
                    
                    .config-section {
                        background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
                        border-radius: 16px;
                        padding: 24px;
                    }
                    
                    .config-item {
                        margin-bottom: 24px;
                    }
                    
                    .config-item:last-child {
                        margin-bottom: 0;
                    }
                    
                    .config-label {
                        font-weight: 600;
                        color: #374151;
                        margin-bottom: 12px;
                        font-size: 14px;
                    }
                    
                    .slider-container {
                        position: relative;
                    }
                    
                    .slider {
                        -webkit-appearance: none;
                        appearance: none;
                        width: 100%;
                        height: 8px;
                        border-radius: 4px;
                        background: #e5e7eb;
                        outline: none;
                        transition: all 0.3s;
                    }
                    
                    .slider::-webkit-slider-thumb {
                        -webkit-appearance: none;
                        appearance: none;
                        width: 20px;
                        height: 20px;
                        border-radius: 50%;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        cursor: pointer;
                        box-shadow: 0 2px 8px rgba(102, 126, 234, 0.3);
                        transition: all 0.3s;
                    }
                    
                    .slider::-webkit-slider-thumb:hover {
                        transform: scale(1.1);
                        box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
                    }
                    
                    .slider::-moz-range-thumb {
                        width: 20px;
                        height: 20px;
                        border-radius: 50%;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        cursor: pointer;
                        border: none;
                        box-shadow: 0 2px 8px rgba(102, 126, 234, 0.3);
                    }
                    
                    .length-display {
                        text-align: center;
                        margin-top: 8px;
                        font-weight: 600;
                        color: #667eea;
                        font-size: 16px;
                    }
                    
                    .characters-section {
                        margin-top: 16px;
                    }
                    
                    .checkbox-group {
                        display: grid;
                        grid-template-columns: repeat(2, 1fr);
                        gap: 12px;
                        margin-top: 12px;
                    }
                    
                    .checkbox-item {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        padding: 12px;
                        background: white;
                        border-radius: 12px;
                        border: 2px solid #e5e7eb;
                        transition: all 0.3s;
                        cursor: pointer;
                    }
                    
                    .checkbox-item:hover {
                        border-color: #667eea;
                        box-shadow: 0 2px 8px rgba(102, 126, 234, 0.1);
                    }
                    
                    .checkbox-item input[type="checkbox"] {
                        width: 20px;
                        height: 20px;
                        cursor: pointer;
                        accent-color: #667eea;
                    }
                    
                    .checkbox-item label {
                        font-weight: 500;
                        color: #374151;
                        cursor: pointer;
                        flex: 1;
                    }
                    
                    .button-group {
                        display: flex;
                        gap: 12px;
                        margin-top: 24px;
                        flex-wrap: wrap;
                    }
                    
                    .btn {
                        padding: 14px 28px;
                        border: none;
                        border-radius: 12px;
                        font-size: 15px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                        font-family: 'Inter', sans-serif;
                        flex: 1;
                        min-width: 120px;
                    }
                    
                    .btn-primary {
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        color: white;
                    }
                    
                    .btn-primary:hover {
                        transform: translateY(-3px);
                        box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                    }
                    
                    .btn-secondary {
                        background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                        color: white;
                    }
                    
                    .btn-secondary:hover {
                        transform: translateY(-3px);
                        box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                    }
                    
                    .notification {
                        position: fixed;
                        top: 50%;
                        left: 50%;
                        transform: translate(-50%, -50%);
                        background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                        color: white;
                        padding: 16px 28px;
                        border-radius: 12px;
                        opacity: 0;
                        transition: opacity 0.5s;
                        visibility: hidden;
                        z-index: 1000;
                        font-weight: 600;
                        box-shadow: 0 10px 25px rgba(16, 185, 129, 0.3);
                    }
                    
                    .notification.show {
                        opacity: 1;
                        visibility: visible;
                    }
                    
                    @media (max-width: 600px) {
                        .container {
                            padding: 30px 24px;
                        }
                        
                        .checkbox-group {
                            grid-template-columns: 1fr;
                        }
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>🔐 Password Generator</h1>
                    <p class="subtitle">Generate secure passwords instantly</p>
                    
                    <div class="password-display-container">
                        <input type="text" id="passwordDisplay" class="password-display" readonly value="Click Generate">
                        <div class="password-actions">
                            <button class="refresh-btn" onclick="generateNewPassword()" title="Generate New">
                                <svg class="refresh-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
                                </svg>
                            </button>
                            <button class="copy-btn btn-primary" onclick="copyPassword()" title="Copy Password">
                                Copy
                            </button>
                        </div>
                    </div>
                    
                    <div class="strength-indicator">
                        <div class="strength-bar-container">
                            <div id="strengthBar" class="strength-bar" style="width: 0%; background: #e5e7eb;"></div>
                        </div>
                        <div id="strengthLabel" class="strength-label" style="color: #6b7280;">
                            <span>No password</span>
                        </div>
                    </div>
                    
                    <div class="config-section">
                        <div class="config-item">
                            <div class="config-label">Password Length: <span id="lengthValue">${defaultLength}</span></div>
                            <div class="slider-container">
                                <input type="range" id="lengthSlider" class="slider" min="${minLength}" max="${maxLength}" value="${defaultLength}" oninput="updateLength(this.value)">
                                <div class="length-display" id="lengthDisplay">${defaultLength}</div>
                            </div>
                        </div>
                        
                        <div class="config-item characters-section">
                            <div class="config-label">Characters Used</div>
                            <div class="checkbox-group">
                                <div class="checkbox-item">
                                    <input type="checkbox" id="uppercase" checked onchange="updatePassword()">
                                    <label for="uppercase">Uppercase</label>
                                </div>
                                <div class="checkbox-item">
                                    <input type="checkbox" id="lowercase" checked onchange="updatePassword()">
                                    <label for="lowercase">Lowercase</label>
                                </div>
                                <div class="checkbox-item">
                                    <input type="checkbox" id="numbers" checked onchange="updatePassword()">
                                    <label for="numbers">Numbers</label>
                                </div>
                                <div class="checkbox-item">
                                    <input type="checkbox" id="symbols" checked onchange="updatePassword()">
                                    <label for="symbols">Symbols</label>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="button-group">
                        <button class="btn btn-primary" onclick="generateNewPassword()">🔄 Generate New</button>
                        <button class="btn btn-secondary" onclick="window.location.href='/'">🏠 Zync Hub</button>
                    </div>
                </div>
                
                <div id="notification" class="notification">✓ Password Copied!</div>
                
                <script>
                    const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
                    const lowercase = 'abcdefghijklmnopqrstuvwxyz';
                    const numbers = '0123456789';
                    const symbols = '!@#$%^&*()_+-=[]{}|;:,.<>?';
                    
                    function generatePassword() {
                        const length = parseInt(document.getElementById('lengthSlider').value);
                        const useUppercase = document.getElementById('uppercase').checked;
                        const useLowercase = document.getElementById('lowercase').checked;
                        const useNumbers = document.getElementById('numbers').checked;
                        const useSymbols = document.getElementById('symbols').checked;
                        
                        // Build character sets array
                        const charSets = [];
                        if (useUppercase) charSets.push({ type: uppercase, name: 'uppercase' });
                        if (useLowercase) charSets.push({ type: lowercase, name: 'lowercase' });
                        if (useNumbers) charSets.push({ type: numbers, name: 'numbers' });
                        if (useSymbols) charSets.push({ type: symbols, name: 'symbols' });
                        
                        if (charSets.length === 0) {
                            alert('Please select at least one character type');
                            document.getElementById('lowercase').checked = true;
                            return generatePassword();
                        }
                        
                        // Build full charset
                        let charset = '';
                        charSets.forEach(set => charset += set.type);
                        
                        // Ensure at least one character from each selected type
                        let password = '';
                        charSets.forEach(set => {
                            const randomChar = set.type.charAt(Math.floor(Math.random() * set.type.length));
                            password += randomChar;
                        });
                        
                        // Fill remaining length with random characters from all charsets
                        const remainingLength = length - password.length;
                        for (let i = 0; i < remainingLength; i++) {
                            password += charset.charAt(Math.floor(Math.random() * charset.length));
                        }
                        
                        // Shuffle password to avoid predictable pattern
                        password = password.split('').sort(() => Math.random() - 0.5).join('');
                        
                        document.getElementById('passwordDisplay').value = password;
                        updateStrength(password);
                    }
                    
                    function calculateStrength(password) {
                        let strength = 0;
                        let strengthLabel = 'Weak';
                        let strengthColor = '#ef4444';
                        
                        if (password.length >= 8) strength += 1;
                        if (password.length >= 12) strength += 1;
                        if (password.length >= 16) strength += 1;
                        
                        if (/[a-z]/.test(password)) strength += 1;
                        if (/[A-Z]/.test(password)) strength += 1;
                        if (/[0-9]/.test(password)) strength += 1;
                        if (/[^a-zA-Z0-9]/.test(password)) strength += 1;
                        
                        if (strength <= 2) {
                            strengthLabel = 'Weak';
                            strengthColor = '#ef4444';
                        } else if (strength <= 4) {
                            strengthLabel = 'Medium';
                            strengthColor = '#f59e0b';
                        } else if (strength <= 6) {
                            strengthLabel = 'Strong';
                            strengthColor = '#10b981';
                        } else {
                            strengthLabel = 'Very Strong';
                            strengthColor = '#059669';
                        }
                        
                        return {
                            level: strength,
                            label: strengthLabel,
                            color: strengthColor,
                            percentage: Math.min((strength / 7) * 100, 100)
                        };
                    }
                    
                    function updateStrength(password) {
                        const strength = calculateStrength(password);
                        const strengthBar = document.getElementById('strengthBar');
                        const strengthLabel = document.getElementById('strengthLabel');
                        
                        strengthBar.style.width = strength.percentage + '%';
                        strengthBar.style.background = strength.color;
                        
                        const shieldIcon = strength.color === '#10b981' || strength.color === '#059669' 
                            ? '🛡️' 
                            : strength.color === '#f59e0b' 
                            ? '⚠️' 
                            : '❌';
                        
                        strengthLabel.innerHTML = \`<span>\${shieldIcon} \${strength.label}</span>\`;
                        strengthLabel.style.color = strength.color;
                    }
                    
                    function updateLength(value) {
                        document.getElementById('lengthValue').textContent = value;
                        document.getElementById('lengthDisplay').textContent = value;
                        updatePassword();
                    }
                    
                    function updatePassword() {
                        const password = document.getElementById('passwordDisplay').value;
                        if (password && password !== 'Click Generate') {
                            generatePassword();
                        }
                    }
                    
                    function generateNewPassword() {
                        generatePassword();
                    }
                    
                    function copyPassword() {
                        const password = document.getElementById('passwordDisplay').value;
                        if (!password || password === 'Click Generate') {
                            alert('Please generate a password first');
                            return;
                        }
                        
                        if (navigator.clipboard) {
                            navigator.clipboard.writeText(password).then(() => {
                                showNotification();
                            }).catch(() => {
                                fallbackCopyTextToClipboard(password);
                            });
                        } else {
                            fallbackCopyTextToClipboard(password);
                        }
                    }
                    
                    function fallbackCopyTextToClipboard(text) {
                        const textArea = document.createElement("textarea");
                        textArea.value = text;
                        textArea.style.position = "fixed";
                        textArea.style.left = "-999999px";
                        document.body.appendChild(textArea);
                        textArea.focus();
                        textArea.select();
                        
                        try {
                            document.execCommand('copy');
                            showNotification();
                        } catch (err) {
                            console.error('Fallback: Unable to copy', err);
                        }
                        
                        document.body.removeChild(textArea);
                    }
                    
                    function showNotification() {
                        const notification = document.getElementById('notification');
                        notification.classList.add('show');
                        setTimeout(() => {
                            notification.classList.remove('show');
                        }, 2000);
                    }
                    
                    // Generate password on page load
                    window.onload = function() {
                        generatePassword();
                    };
                </script>
                    ${renderToolAdSnippet()}
                </body>
            </html>
        `);
    });
    
    console.log('Password Generator service initialized');
}

module.exports = { init };

