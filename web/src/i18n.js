// Phone screens only. Hindi and Marathi wording needs a native speaker's check before field use.
const TEXT = {
  en: {
    siteTitle: 'Site check', labTitle: 'Lab result', scan: 'Scan truck QR', stopScan: 'Stop camera', noCamera: 'Camera not available. Pick the truck below.',
    pick: 'Or pick a truck', none: 'No trucks waiting', unknown: 'This code is not a truck on your list', minutes: 'min since mixing', limit: 'limit',
    late: 'Over the time limit. Check before pouring.', soon: 'Close to the time limit.', slump: 'Slump (mm)', badSlump: 'Slump is outside the allowed range',
    water: 'Water added (litres)', bay: 'Where is it poured?', pumpHours: 'Pump hours', photo: 'Photo', photoNeeded: 'Photo (required)',
    reason: 'Why accept it anyway?', accept: 'Accept and pour', refuse: 'Refuse truck', refuseReason: 'Why is it refused?', back: 'Back', minReason: 'Write at least 3 characters.', refresh: 'Check again',
    age: 'Test age', days: 'days', cube: 'Cube', submit: 'Send result', sent: 'Saved', queuedMsg: 'No signal. Saved on this phone, will send later.',
    waiting: 'Waiting to send', failedMsg: 'These entries were not accepted:', dismiss: 'Dismiss', offline: 'No signal',
    fill: 'Fill all fields', signOut: 'Sign out', working: 'Working...', chooseBay: 'Choose the bay', telegram: 'Link Telegram alerts', telegramSend: 'Send this to the Telegram bot:', location: 'Location recorded', noLocation: 'Location not available',
  },
  hi: {
    siteTitle: 'साइट जाँच', labTitle: 'लैब परिणाम', scan: 'ट्रक का QR स्कैन करें', stopScan: 'कैमरा बंद करें', noCamera: 'कैमरा उपलब्ध नहीं। नीचे से ट्रक चुनें।',
    pick: 'या ट्रक चुनें', none: 'कोई ट्रक प्रतीक्षा में नहीं', unknown: 'यह कोड आपकी सूची के किसी ट्रक का नहीं है', minutes: 'मिनट मिक्सिंग के बाद', limit: 'सीमा',
    late: 'समय सीमा पार। डालने से पहले जाँचें।', soon: 'समय सीमा करीब है।', slump: 'स्लम्प (मिमी)', badSlump: 'स्लम्प तय सीमा से बाहर है',
    water: 'मिलाया गया पानी (लीटर)', bay: 'कहाँ डाला जा रहा है?', pumpHours: 'पंप के घंटे', photo: 'फोटो', photoNeeded: 'फोटो (ज़रूरी)',
    reason: 'फिर भी क्यों स्वीकार करें?', accept: 'स्वीकार करें और डालें', refuse: 'ट्रक लौटाएँ', refuseReason: 'क्यों लौटा रहे हैं?', back: 'वापस', minReason: 'कम से कम 3 अक्षर लिखें।', refresh: 'फिर जाँचें',
    age: 'परीक्षण की आयु', days: 'दिन', cube: 'क्यूब', submit: 'परिणाम भेजें', sent: 'सेव हो गया', queuedMsg: 'सिग्नल नहीं है। फ़ोन में सेव है, बाद में भेजा जाएगा।',
    waiting: 'भेजना बाकी', failedMsg: 'ये प्रविष्टियाँ स्वीकार नहीं हुईं:', dismiss: 'हटाएँ', offline: 'सिग्नल नहीं',
    fill: 'सभी खाने भरें', signOut: 'साइन आउट', working: 'हो रहा है...', chooseBay: 'बे चुनें', telegram: 'Telegram सूचना जोड़ें', telegramSend: 'यह Telegram बॉट को भेजें:', location: 'स्थान दर्ज', noLocation: 'स्थान उपलब्ध नहीं',
  },
  mr: {
    siteTitle: 'साइट तपासणी', labTitle: 'प्रयोगशाळा निकाल', scan: 'ट्रकचा QR स्कॅन करा', stopScan: 'कॅमेरा बंद करा', noCamera: 'कॅमेरा उपलब्ध नाही. खालून ट्रक निवडा.',
    pick: 'किंवा ट्रक निवडा', none: 'कोणताही ट्रक थांबलेला नाही', unknown: 'हा कोड तुमच्या यादीतील ट्रकचा नाही', minutes: 'मिनिटे मिक्सिंगनंतर', limit: 'मर्यादा',
    late: 'वेळेची मर्यादा ओलांडली. ओतण्यापूर्वी तपासा.', soon: 'वेळेची मर्यादा जवळ आली आहे.', slump: 'स्लम्प (मिमी)', badSlump: 'स्लम्प ठरलेल्या मर्यादेबाहेर आहे',
    water: 'घातलेले पाणी (लिटर)', bay: 'कुठे ओतत आहात?', pumpHours: 'पंपाचे तास', photo: 'फोटो', photoNeeded: 'फोटो (आवश्यक)',
    reason: 'तरीही का स्वीकारायचे?', accept: 'स्वीकारा आणि ओता', refuse: 'ट्रक परत पाठवा', refuseReason: 'का परत पाठवत आहात?', back: 'मागे', minReason: 'किमान 3 अक्षरे लिहा.', refresh: 'पुन्हा तपासा',
    age: 'चाचणीचे वय', days: 'दिवस', cube: 'क्यूब', submit: 'निकाल पाठवा', sent: 'जतन झाले', queuedMsg: 'सिग्नल नाही. फोनमध्ये जतन केले, नंतर पाठवले जाईल.',
    waiting: 'पाठवायचे बाकी', failedMsg: 'या नोंदी स्वीकारल्या गेल्या नाहीत:', dismiss: 'काढा', offline: 'सिग्नल नाही',
    fill: 'सर्व रकाने भरा', signOut: 'साइन आउट', working: 'सुरू आहे...', chooseBay: 'बे निवडा', telegram: 'Telegram सूचना जोडा', telegramSend: 'हे Telegram बॉटला पाठवा:', location: 'ठिकाण नोंदले', noLocation: 'ठिकाण उपलब्ध नाही',
  },
}

export const LANGS = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' }
export const translator = (lang) => (key) => TEXT[lang]?.[key] ?? TEXT.en[key]
