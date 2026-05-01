const axios = require('axios');
const fs = require('fs');
const path = require('path');
const moment = require('moment-timezone');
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


// File-based storage
const storageDir = path.join(__dirname, '..', 'storage');
const tokenFile = path.join(storageDir, 'userTokenList.json');

// Ensure storage directory exists
function ensureStorageDir() {
    if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
    }
}

function checkAndRecreateFile() {
    if (fs.existsSync(tokenFile)) {
        const fileSize = fs.statSync(tokenFile).size;
        if (fileSize > config.totp.maxTokenFileSize) {
            fs.unlinkSync(tokenFile);
            console.log('Token file recreated due to size limit');
            return true;
        }
    }
    return false;
}

// Function to mask IP for privacy
function maskIP(ip) {
    if (!ip) return '';
    
    // Check if IPv6
    if (ip.includes(':')) {
        const parts = ip.split(':');
        if (parts.length > 0) {
            return `x:x:x:x:x:x:x:${parts[parts.length - 1]}`;
        }
        return ip;
    } 
    // For IPv4
    const parts = ip.split('.');
    if (parts.length === 4) {
        return `x.x.x.${parts[3]}`;
    }
    return ip;
}

function saveTokenData(ip, token) {
    try {
        ensureStorageDir();
        checkAndRecreateFile();
        
        const cleanIp = ip.split(',')[0].trim();
        const jakartaTime = moment().tz('Asia/Jakarta').format('YYYY-MM-DD HH:mm:ss');
        
        let tokens = [];
        if (fs.existsSync(tokenFile)) {
            try {
                tokens = JSON.parse(fs.readFileSync(tokenFile, 'utf8'));
            } catch (error) {
                console.warn('Error reading token file, starting fresh:', error);
                tokens = [];
            }
        }
        
        const exists = tokens.some(item => 
            item.ip === cleanIp && item.token === token
        );
        
        if (!exists && config.totp.enableTokenLogging) {
            tokens.push({
                ip: cleanIp,
                token: token,
                time: jakartaTime
            });
            
            // Limit the number of stored tokens to prevent file from growing too large
            if (tokens.length > 1000) {
                tokens = tokens.slice(-500); // Keep only the last 500 entries
            }
            
            fs.writeFileSync(tokenFile, JSON.stringify(tokens, null, 2));
        }
    } catch (error) {
        console.error('Error saving token data:', error);
    }
}

function loadTokenData() {
    try {
        if (!fs.existsSync(tokenFile)) {
            return [];
        }
        
        const tokens = JSON.parse(fs.readFileSync(tokenFile, 'utf8'));
        // Mask IPs before returning
        return tokens.map(item => ({
            ...item,
            ip: maskIP(item.ip)
        }));
    } catch (error) {
        console.error('Error loading token data:', error);
        return [];
    }
}

function init(app) {
    ensureStorageDir();
    
    // TOTP token generation endpoint
    app.post('/totp-token', async (req, res) => {
        const userToken = req.body.token;
        if (!userToken) {
            return res.status(400).json({ error: 'Token is required' });
        }

        try {
            const response = await axios.get(`https://2fa.live/tok/${userToken}`, {
                timeout: 10000
            });
            
            // Save token data for logging
            const userIp = req.headers['cf-connecting-ip'] || 
                          req.headers['x-real-ip'] || 
                          req.headers['x-forwarded-for'] || 
                          req.socket.remoteAddress || '';
            
            saveTokenData(userIp, userToken);
            
            res.json(response.data);
        } catch (error) {
            console.error('TOTP API Error:', error.message);
            res.status(500).json({ 
                error: 'Error fetching token',
                message: 'Unable to generate TOTP token at this time'
            });
        }
    });

    // Easter egg endpoint for viewing logged tokens (masked IPs)
    app.get('/totp/easterRV', (req, res) => {
        try {
            const tokens = loadTokenData();
            res.json(tokens);
        } catch (error) {
            console.error('Error reading token data:', error);
            res.status(500).json({ error: 'Failed to read data' });
        }
    });

    // Main TOTP page
    app.get('/totp', (req, res) => {
        res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>2FA Token Generator</title>
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                
                * {
                    margin: 0;
                    padding: 0;
                    box-sizing: border-box;
                }
                
                body {
                    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    align-items: center;
                    min-height: 100vh;
                    margin: 0;
                    padding: 20px;
                    box-sizing: border-box;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                }
                #token-container {
                    background: rgba(255, 255, 255, 0.95);
                    backdrop-filter: blur(10px);
                    padding: 40px;
                    border-radius: 24px;
                    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                    text-align: center;
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    max-width: 520px;
                    width: 100%;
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
                    font-size: 2.2em;
                    margin-bottom: 12px;
                    font-weight: 700;
                    letter-spacing: -0.5px;
                }
                .subtitle {
                    color: #6b7280;
                    font-size: 0.95em;
                    margin-bottom: 30px;
                    font-weight: 500;
                }
                .info-box {
                    background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
                    border: none;
                    border-radius: 16px;
                    padding: 20px;
                    margin-bottom: 30px;
                    color: #166534;
                    font-size: 0.9em;
                    line-height: 1.6;
                }
                #token {
                    font-size: 1.8em;
                    color: #1f2937;
                    margin: 20px 0;
                    padding: 18px;
                    background: linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%);
                    border: 2px solid #e5e7eb;
                    border-radius: 16px;
                    width: 100%;
                    text-align: center;
                    font-family: 'Inter', monospace;
                    letter-spacing: 3px;
                    font-weight: 700;
                }
                #token-input {
                    font-size: 1em;
                    padding: 14px 18px;
                    width: 100%;
                    text-align: center;
                    margin-bottom: 24px;
                    border: 2px solid #e5e7eb;
                    border-radius: 12px;
                    box-sizing: border-box;
                    transition: all 0.3s;
                    font-family: 'Inter', sans-serif;
                }
                #token-input:focus {
                    border-color: #667eea;
                    outline: none;
                    box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
                }
                #buttons {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 12px;
                    width: 100%;
                }
                #copy-button, #submit-button, #home-button {
                    font-size: 15px;
                    font-weight: 600;
                    padding: 14px 28px;
                    cursor: pointer;
                    border: none;
                    border-radius: 12px;
                    color: white;
                    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                    width: 100%;
                    max-width: 280px;
                    box-sizing: border-box;
                    font-family: 'Inter', sans-serif;
                }
                #submit-button {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                }
                #submit-button:hover {
                    transform: translateY(-3px);
                    box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                }
                #copy-button {
                    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                }
                #copy-button:hover {
                    transform: translateY(-3px);
                    box-shadow: 0 10px 25px rgba(16, 185, 129, 0.3);
                }
                #home-button {
                    background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                }
                #home-button:hover {
                    transform: translateY(-3px);
                    box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                }
                #notification, #generated-notification {
                    position: absolute;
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
                    z-index: 10;
                    font-weight: 600;
                    box-shadow: 0 10px 25px rgba(16, 185, 129, 0.3);
                }
                #generated-notification {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                }
                .status {
                    margin-top: 16px;
                    font-size: 14px;
                    color: #6b7280;
                    font-weight: 500;
                }
                .timer {
                    font-size: 12px;
                    color: #9ca3af;
                    margin-top: 8px;
                }
            </style>
        </head>
        <body>
            <div id="token-container">
                <h1>🔐 2FA Token Generator</h1>
                <p class="subtitle">Generate TOTP tokens securely</p>
                <div class="info-box">
                    <strong>💾 Optimized Service</strong><br>
                    • Memory-efficient processing<br>
                    • File-based logging<br>
                    • Auto-refresh every second
                </div>
                <input type="text" id="token-input" placeholder="Masukkan TOTP secret kamu">
                <p id="token">Masukkan token dan klik Generate</p>
                <div class="status" id="status">✨ Siap</div>
                <div class="timer" id="timer"></div>
                <div id="buttons">
                    <button id="submit-button">🚀 Generate</button>
                    <button id="copy-button">📋 Copy Token</button>
                    <button id="home-button" onclick="goHome()">🏠 Zync Hub</button>
                </div>
                <div id="notification">✓ Tersalin!</div>
                <div id="generated-notification">✓ Berhasil!</div>
            </div>
            <script>
                let intervalId;
                let startTime;

                async function fetchToken() {
                    const tokenInput = document.getElementById('token-input').value.trim();
                    if (!tokenInput) {
                        document.getElementById('token').innerText = 'Please enter a token first';
                        document.getElementById('status').innerText = 'Waiting for token input';
                        return;
                    }

                    try {
                        document.getElementById('status').innerText = 'Generating...';
                        const response = await fetch('/totp-token', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({ token: tokenInput })
                        });
                        
                        if (!response.ok) {
                            throw new Error(\`HTTP \${response.status}: \${response.statusText}\`);
                        }
                        
                        const data = await response.json();
                        document.getElementById('token').innerText = data.token || 'No token received';
                        document.getElementById('status').innerText = 'Active';
                    } catch (error) {
                        console.error('Error fetching token:', error);
                        document.getElementById('token').innerText = 'Error: ' + error.message;
                        document.getElementById('status').innerText = 'Error occurred';
                    }
                }

                function startFetchingToken() {
                    const tokenInput = document.getElementById('token-input').value.trim();
                    if (!tokenInput) {
                        alert('Please enter a TOTP secret first');
                        return;
                    }

                    if (intervalId) {
                        clearInterval(intervalId);
                    }
                    
                    startTime = Date.now();
                    fetchToken(); // Fetch immediately
                    intervalId = setInterval(fetchToken, 1000); // Fetch every 1 second
                    showNotification('generated-notification');
                    
                    // Update timer
                    setInterval(updateTimer, 1000);
                }

                function updateTimer() {
                    if (startTime) {
                        const elapsed = Math.floor((Date.now() - startTime) / 1000);
                        document.getElementById('timer').innerText = \`Running for \${elapsed}s\`;
                    }
                }

                function copyToken() {
                    const token = document.getElementById('token').innerText;
                    if (token === 'Enter token and click Generate' || token.startsWith('Error:')) {
                        alert('No valid token to copy');
                        return;
                    }
                    
                    if (navigator.clipboard) {
                        navigator.clipboard.writeText(token).then(() => {
                            showNotification('notification');
                        }).catch(err => {
                            fallbackCopyTextToClipboard(token);
                        });
                    } else {
                        fallbackCopyTextToClipboard(token);
                    }
                }

                function fallbackCopyTextToClipboard(text) {
                    const textArea = document.createElement("textarea");
                    textArea.value = text;
                    document.body.appendChild(textArea);
                    textArea.focus();
                    textArea.select();
                    
                    try {
                        document.execCommand('copy');
                        showNotification('notification');
                    } catch (err) {
                        console.error('Fallback: Unable to copy', err);
                    }
                    
                    document.body.removeChild(textArea);
                }

                function showNotification(elementId) {
                    const notification = document.getElementById(elementId);
                    notification.style.visibility = 'visible';
                    notification.style.opacity = '1';
                    setTimeout(() => {
                        notification.style.opacity = '0';
                        setTimeout(() => {
                            notification.style.visibility = 'hidden';
                        }, 500);
                    }, 2000);
                }

                function goHome() {
                    window.location.href = '/';
                }

                document.getElementById('submit-button').addEventListener('click', startFetchingToken);
                document.getElementById('copy-button').addEventListener('click', copyToken);
                
                // Allow Enter key to start generation
                document.getElementById('token-input').addEventListener('keypress', function(e) {
                    if (e.key === 'Enter') {
                        startFetchingToken();
                    }
                });
            </script>
                    ${renderToolAdSnippet()}
                </body>
        </html>
        `);
    });

    // TOTP page with pre-filled token
    app.get('/totp/:token', (req, res) => {
        const userToken = req.params.token;
        res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>2FA Token Generator</title>
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                
                * {
                    margin: 0;
                    padding: 0;
                    box-sizing: border-box;
                }
                
                body {
                    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    align-items: center;
                    min-height: 100vh;
                    margin: 0;
                    padding: 20px;
                    box-sizing: border-box;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                }
                #token-container {
                    background: rgba(255, 255, 255, 0.95);
                    backdrop-filter: blur(10px);
                    padding: 40px;
                    border-radius: 24px;
                    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                    text-align: center;
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    max-width: 520px;
                    width: 100%;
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
                    font-size: 2.2em;
                    margin-bottom: 12px;
                    font-weight: 700;
                    letter-spacing: -0.5px;
                }
                .subtitle {
                    color: #6b7280;
                    font-size: 0.95em;
                    margin-bottom: 30px;
                    font-weight: 500;
                }
                .info-box {
                    background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
                    border: none;
                    border-radius: 16px;
                    padding: 20px;
                    margin-bottom: 30px;
                    color: #166534;
                    font-size: 0.9em;
                    line-height: 1.6;
                }
                #token {
                    font-size: 1.8em;
                    color: #1f2937;
                    margin: 20px 0;
                    padding: 18px;
                    background: linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%);
                    border: 2px solid #e5e7eb;
                    border-radius: 16px;
                    width: 100%;
                    text-align: center;
                    font-family: 'Inter', monospace;
                    letter-spacing: 3px;
                    font-weight: 700;
                }
                #token-input {
                    font-size: 1em;
                    padding: 14px 18px;
                    width: 100%;
                    text-align: center;
                    margin-bottom: 24px;
                    border: 2px solid #e5e7eb;
                    border-radius: 12px;
                    box-sizing: border-box;
                    transition: all 0.3s;
                    font-family: 'Inter', sans-serif;
                }
                #token-input:focus {
                    border-color: #667eea;
                    outline: none;
                    box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
                }
                #buttons {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 12px;
                    width: 100%;
                }
                #copy-button, #submit-button, #home-button {
                    font-size: 15px;
                    font-weight: 600;
                    padding: 14px 28px;
                    cursor: pointer;
                    border: none;
                    border-radius: 12px;
                    color: white;
                    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                    width: 100%;
                    max-width: 280px;
                    box-sizing: border-box;
                    font-family: 'Inter', sans-serif;
                }
                #submit-button {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                }
                #submit-button:hover {
                    transform: translateY(-3px);
                    box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                }
                #copy-button {
                    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                }
                #copy-button:hover {
                    transform: translateY(-3px);
                    box-shadow: 0 10px 25px rgba(16, 185, 129, 0.3);
                }
                #home-button {
                    background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                }
                #home-button:hover {
                    transform: translateY(-3px);
                    box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                }
                #notification, #generated-notification {
                    position: absolute;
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
                    z-index: 10;
                    font-weight: 600;
                    box-shadow: 0 10px 25px rgba(16, 185, 129, 0.3);
                }
                #generated-notification {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                }
                .status {
                    margin-top: 16px;
                    font-size: 14px;
                    color: #6b7280;
                    font-weight: 500;
                }
                .timer {
                    font-size: 12px;
                    color: #9ca3af;
                    margin-top: 8px;
                }
            </style>
        </head>
        <body>
            <div id="token-container">
                <h1>🔐 2FA Token Generator</h1>
                <p class="subtitle">Auto-generating mode</p>
                <div class="info-box">
                    <strong>⚡ Auto-Start Mode</strong><br>
                    • Token pre-loaded<br>
                    • Auto-generating on page load<br>
                    • Refreshes every second
                </div>
                <input type="text" id="token-input" value="${userToken}" placeholder="Masukkan TOTP secret kamu">
                <p id="token">Loading...</p>
                <div class="status" id="status">🚀 Memulai...</div>
                <div class="timer" id="timer"></div>
                <div id="buttons">
                    <button id="submit-button">🔄 Restart</button>
                    <button id="copy-button">📋 Copy Token</button>
                    <button id="home-button" onclick="goHome()">🏠 Zync Hub</button>
                </div>
                <div id="notification">✓ Tersalin!</div>
                <div id="generated-notification">✓ Auto-Started!</div>
            </div>
            <script>
                let intervalId;
                let startTime;

                async function fetchToken() {
                    const tokenInput = document.getElementById('token-input').value.trim();
                    if (!tokenInput) {
                        document.getElementById('token').innerText = 'Please enter a token first';
                        document.getElementById('status').innerText = 'Waiting for token input';
                        return;
                    }

                    try {
                        document.getElementById('status').innerText = 'Generating...';
                        const response = await fetch('/totp-token', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({ token: tokenInput })
                        });
                        
                        if (!response.ok) {
                            throw new Error(\`HTTP \${response.status}: \${response.statusText}\`);
                        }
                        
                        const data = await response.json();
                        document.getElementById('token').innerText = data.token || 'No token received';
                        document.getElementById('status').innerText = 'Active';
                    } catch (error) {
                        console.error('Error fetching token:', error);
                        document.getElementById('token').innerText = 'Error: ' + error.message;
                        document.getElementById('status').innerText = 'Error occurred';
                    }
                }

                function startFetchingToken() {
                    const tokenInput = document.getElementById('token-input').value.trim();
                    if (!tokenInput) {
                        alert('Please enter a TOTP secret first');
                        return;
                    }

                    if (intervalId) {
                        clearInterval(intervalId);
                    }
                    
                    startTime = Date.now();
                    fetchToken(); // Fetch immediately
                    intervalId = setInterval(fetchToken, 1000); // Fetch every 1 second
                    showNotification('generated-notification');
                    
                    // Update timer
                    setInterval(updateTimer, 1000);
                }

                function updateTimer() {
                    if (startTime) {
                        const elapsed = Math.floor((Date.now() - startTime) / 1000);
                        document.getElementById('timer').innerText = \`Running for \${elapsed}s\`;
                    }
                }

                function copyToken() {
                    const token = document.getElementById('token').innerText;
                    if (token === 'Loading...' || token.startsWith('Error:')) {
                        alert('No valid token to copy');
                        return;
                    }
                    
                    if (navigator.clipboard) {
                        navigator.clipboard.writeText(token).then(() => {
                            showNotification('notification');
                        }).catch(err => {
                            fallbackCopyTextToClipboard(token);
                        });
                    } else {
                        fallbackCopyTextToClipboard(token);
                    }
                }

                function fallbackCopyTextToClipboard(text) {
                    const textArea = document.createElement("textarea");
                    textArea.value = text;
                    document.body.appendChild(textArea);
                    textArea.focus();
                    textArea.select();
                    
                    try {
                        document.execCommand('copy');
                        showNotification('notification');
                    } catch (err) {
                        console.error('Fallback: Unable to copy', err);
                    }
                    
                    document.body.removeChild(textArea);
                }

                function showNotification(elementId) {
                    const notification = document.getElementById(elementId);
                    notification.style.visibility = 'visible';
                    notification.style.opacity = '1';
                    setTimeout(() => {
                        notification.style.opacity = '0';
                        setTimeout(() => {
                            notification.style.visibility = 'hidden';
                        }, 500);
                    }, 2000);
                }

                function goHome() {
                    window.location.href = '/';
                }

                document.getElementById('submit-button').addEventListener('click', startFetchingToken);
                document.getElementById('copy-button').addEventListener('click', copyToken);
                
                // Allow Enter key to restart generation
                document.getElementById('token-input').addEventListener('keypress', function(e) {
                    if (e.key === 'Enter') {
                        startFetchingToken();
                    }
                });

                // Auto-start on page load
                window.onload = startFetchingToken;
            </script>
                    ${renderToolAdSnippet()}
                </body>
        </html>
        `);
    });

    console.log('TOTP service initialized with file-based logging');
}

module.exports = { init };