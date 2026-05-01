const axios = require('axios');
const fs = require('fs');
const path = require('path');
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


// Try to load polygon lookup, but gracefully handle if geojson file is missing
let PolygonLookup = null;
let lookup = null;

try {
    PolygonLookup = require('polygon-lookup');
    const geojsonPath = path.join(__dirname, '..', 'uk-geojson-file.geojson');
    if (fs.existsSync(geojsonPath)) {
        const geojson = JSON.parse(fs.readFileSync(geojsonPath));
        lookup = new PolygonLookup(geojson);
        console.log('UK GeoJSON loaded successfully');
    } else {
        console.warn('uk-geojson-file.geojson not found, using basic coordinate generation');
    }
} catch (error) {
    console.warn('polygon-lookup not available or geojson file missing, using basic coordinate generation');
}

async function fetchAddressData() {
    let retries = 0;
    const maxRetries = config.addressGenerator.maxRetries;
    
    while (retries < maxRetries) {
        try {
            const coordinates = await generateLatLon();
            console.log(`Generated coordinates: ${coordinates.latitude}, ${coordinates.longitude}`);

            const lat = coordinates.latitude;
            const lon = coordinates.longitude;
            
            if (lat === "false" || lon === "false") {
                retries++;
                continue;
            }

            const response = await axios.get(
                `https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lon}&apiKey=${config.addressGenerator.apiKey}`,
                { timeout: 10000 }
            );

            const addressData = response.data.features[0]?.properties;

            if (!addressData) {
                retries++;
                continue;
            }

            const housenumber = addressData.housenumber;
            const street = housenumber ? `${housenumber} ${addressData.street}` : addressData.street;
            const city = addressData.city;
            const state = addressData.state;
            const postcode = addressData.postcode;
            const fullAddress = addressData.formatted;

            // Check if we have complete address data
            if (!street || !city || !state || !postcode) {
                retries++;
                continue;
            }

            return {
                street,
                city,
                state,
                postcode,
                fullAddress,
                coordinates: {
                    latitude: lat,
                    longitude: lon
                }
            };

        } catch (error) {
            console.error(`Address generation attempt ${retries + 1} failed:`, error.message);
            retries++;
            
            // Wait a bit before retrying to avoid hammering the API
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    
    return null;
}

async function generateLatLon() {
    // UK geographic boundaries
    const minLat = 49.955126; // Southern boundary
    const maxLat = 60.844444; // Northern boundary  
    const minLng = -8.129882; // Western boundary
    const maxLng = 1.682373;  // Eastern boundary

    if (lookup) {
        // Use polygon lookup if available
        let isInsidePolygon = false;
        let randomLat, randomLng;
        let attempts = 0;
        const maxAttempts = 100;

        while (!isInsidePolygon && attempts < maxAttempts) {
            randomLat = Math.random() * (maxLat - minLat) + minLat;
            randomLng = Math.random() * (maxLng - minLng) + minLng;

            const poly = lookup.search(randomLng, randomLat);
            if (poly) {
                isInsidePolygon = true;
            }
            attempts++;
        }

        if (isInsidePolygon) {
            return {
                latitude: randomLat.toString().slice(0, 9),
                longitude: randomLng.toString().slice(0, 9)
            };
        }
    }
    
    // Fallback to basic random generation within UK boundaries
    const randomLat = Math.random() * (maxLat - minLat) + minLat;
    const randomLng = Math.random() * (maxLng - minLng) + minLng;
    
    return {
        latitude: randomLat.toString().slice(0, 9),
        longitude: randomLng.toString().slice(0, 9)
    };
}

function init(app) {
    // Address generator web interface
    app.get('/address-generator', async (req, res) => {
        const addressData = await fetchAddressData();

        if (!addressData) {
            res.status(500).send(`
                <!DOCTYPE html>
                <html lang="en">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Address Generator - Error</title>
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
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            padding: 20px;
                            box-sizing: border-box;
                        }
                        .container {
                            background: rgba(255, 255, 255, 0.95);
                            backdrop-filter: blur(10px);
                            padding: 50px 40px;
                            border-radius: 24px;
                            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                            max-width: 520px;
                            width: 100%;
                            text-align: center;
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
                        .emoji {
                            font-size: 3.5em;
                            margin-bottom: 20px;
                        }
                        h1 { 
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            -webkit-background-clip: text;
                            -webkit-text-fill-color: transparent;
                            background-clip: text;
                            margin-bottom: 16px;
                            font-size: 2em;
                            font-weight: 700;
                        }
                        p { 
                            color: #6b7280; 
                            margin-bottom: 30px; 
                            line-height: 1.6;
                        }
                        button {
                            padding: 14px 32px;
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            color: white;
                            border: none;
                            border-radius: 12px;
                            cursor: pointer;
                            font-size: 15px;
                            font-weight: 600;
                            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                            margin: 6px;
                            font-family: 'Inter', sans-serif;
                        }
                        button:hover {
                            transform: translateY(-3px);
                            box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                        }
                        .secondary {
                            background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                        }
                        .secondary:hover {
                            box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                        }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="emoji">⚠️</div>
                        <h1>Gagal Generate Alamat</h1>
                        <p>Tidak dapat membuat alamat UK yang valid saat ini. Mungkin karena rate limit API atau masalah sementara.</p>
                        <button onclick="window.location.reload()">🔄 Coba Lagi</button>
                        <button class="secondary" onclick="window.location.href='/'">🏠 Zync Hub</button>
                    </div>
                    ${renderToolAdSnippet()}
                </body>
                </html>
            `);
            return;
        }

        res.send(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>UK Address Generator</title>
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
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        padding: 20px;
                        box-sizing: border-box;
                    }
                    .container {
                        background: rgba(255, 255, 255, 0.95);
                        backdrop-filter: blur(10px);
                        padding: 40px;
                        border-radius: 24px;
                        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                        max-width: 650px;
                        width: 100%;
                        text-align: center;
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
                        margin-bottom: 12px;
                        font-size: 2.2em;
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
                    .address-item {
                        margin-bottom: 20px;
                        background: white;
                        border-radius: 16px;
                        padding: 20px;
                        border: 2px solid #e5e7eb;
                        transition: all 0.3s;
                    }
                    .address-item:hover {
                        border-color: #667eea;
                        box-shadow: 0 4px 12px rgba(102, 126, 234, 0.1);
                    }
                    .address-label {
                        font-weight: 600;
                        color: #374151;
                        margin-bottom: 12px;
                        font-size: 13px;
                        text-transform: uppercase;
                        letter-spacing: 0.8px;
                    }
                    .address-value {
                        margin: 0;
                        padding: 14px 16px;
                        background: linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%);
                        border: none;
                        border-radius: 12px;
                        text-align: left;
                        word-wrap: break-word;
                        white-space: pre-wrap;
                        font-family: 'Inter', sans-serif;
                        font-size: 14px;
                        color: #1f2937;
                        line-height: 1.6;
                    }
                    button {
                        margin-top: 12px;
                        padding: 12px 28px;
                        background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                        color: white;
                        border: none;
                        border-radius: 12px;
                        cursor: pointer;
                        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                        font-size: 14px;
                        font-weight: 600;
                        font-family: 'Inter', sans-serif;
                    }
                    button:hover {
                        transform: translateY(-3px);
                        box-shadow: 0 10px 25px rgba(16, 185, 129, 0.3);
                    }
                    .button-group {
                        display: flex;
                        flex-direction: column;
                        justify-content: center;
                        gap: 12px;
                        flex-wrap: wrap;
                        margin-top: 30px;
                    }
                    .secondary {
                        background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                    }
                    .secondary:hover {
                        box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                    }
                    .success {
                        background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                    }
                    .copied-message {
                        display: none;
                        margin-top: 12px;
                        color: #10b981;
                        font-weight: 600;
                        opacity: 1;
                        transition: opacity 1s ease-out;
                        font-size: 14px;
                    }
                    .show {
                        display: block;
                        opacity: 1;
                    }
                    .fade {
                        opacity: 0;
                    }
                    .coordinates {
                        font-size: 12px;
                        color: #6b7280;
                        margin-top: 20px;
                        padding: 12px;
                        background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
                        border-radius: 12px;
                    }
                    @media (max-width: 600px) {
                        .container {
                            padding: 30px 24px;
                        }
                        .button-group {
                            flex-direction: column;
                        }
                        button {
                            width: 100%;
                        }
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>🏠 UK Address Generator</h1>
                    <p class="subtitle">Generate random UK addresses instantly</p>
                    <div class="info-box">
                        <strong>💾 Optimized Service</strong><br>
                        • Memory-efficient processing<br>
                        • Geographic validation<br>
                        • API rate limiting protection
                    </div>
                    <div id="address-container">
                        ${Object.entries({
                            '📍 Street': addressData.street,
                            '🏙️ City': addressData.city, 
                            '🗺️ State': addressData.state,
                            '📮 Postcode': addressData.postcode,
                            '📬 Full Address': addressData.fullAddress
                        }).map(([key, value]) => `
                            <div class="address-item">
                                <div class="address-label">${key}</div>
                                <pre class="address-value">${value}</pre>
                                <button onclick="copyText('${value.replace(/'/g, "\\'")}', this)" class="success">📋 Copy</button>
                                <div class="copied-message">✓ Copied!</div>
                            </div>
                        `).join('')}
                        <div class="coordinates">
                            📍 Generated coordinates: ${addressData.coordinates.latitude}, ${addressData.coordinates.longitude}
                        </div>
                    </div>
                    
                    <div class="button-group">
                        <button onclick="window.location.reload()" class="success">🔄 Generate New</button>
                        <button onclick="window.location.href='/'" class="secondary">🏠 Zync Hub</button>
                    </div>
                </div>

                <script>
                    function copyText(text, button) {
                        if (navigator.clipboard) {
                            navigator.clipboard.writeText(text).then(() => {
                                showCopiedMessage(button.parentElement);
                            }).catch(() => {
                                fallbackCopyTextToClipboard(text, button);
                            });
                        } else {
                            fallbackCopyTextToClipboard(text, button);
                        }
                    }

                    function fallbackCopyTextToClipboard(text, button) {
                        const textarea = document.createElement('textarea');
                        textarea.value = text;
                        document.body.appendChild(textarea);
                        textarea.select();
                        try {
                            document.execCommand('copy');
                            showCopiedMessage(button.parentElement);
                        } catch (err) {
                            console.error('Failed to copy:', err);
                        }
                        document.body.removeChild(textarea);
                    }

                    function showCopiedMessage(addressDiv) {
                        const message = addressDiv.querySelector('.copied-message');
                        message.classList.add('show');
                        setTimeout(() => {
                            message.classList.add('fade');
                            setTimeout(() => {
                                message.classList.remove('show', 'fade');
                            }, 1000);
                        }, 1500);
                    }
                </script>
                    ${renderToolAdSnippet()}
                </body>
            </html>
        `);
    });

    // API endpoint for address generation
    app.get('/api-addgen', async (req, res) => {
        try {
            const addressData = await fetchAddressData();
            console.log('API request - generated address:', addressData);
            
            if (!addressData) {
                return res.status(500).json({ 
                    error: 'Unable to generate address',
                    message: 'Failed to generate a valid UK address after multiple attempts'
                });
            }
            
            res.json(addressData);
        } catch (error) {
            console.error('API address generation error:', error);
            res.status(500).json({ 
                error: 'Internal server error',
                message: 'An error occurred while generating the address'
            });
        }
    });

    console.log('Address Generator service initialized');
}

module.exports = { init };