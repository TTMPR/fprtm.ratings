window.TTMPR_MEMBERSHIP_CONFIG = {
  // Public publishable client configuration; no service-role or other secrets.
  supabaseUrl: "https://qrvyfdpwtearfpjruwja.supabase.co",
  supabasePublishableKey: "sb_publishable_mM59efPqpcgrR3g3_6F_Ww_h1jg4PyV",
  paymentEnabled: true,
  annualFee: 20,
  currency: "USD",
  // Activate only after confirming the generated link opens the Federation’s /FPRTM merchant.
  athMovilPayUrl: "https://pagos.athmovilapp.com/pagoPorCodigo.html?id=686cd0cb-1395-4ebb-96b1-96719cd6f5e9",
  athMovilDisplay: "/FPRTM",
  supportWhatsApp: "17872483994"
};

// Never accept WhatsApp or an arbitrary URL as the payment destination.
window.fptmAthMovilPayUrl = function (value) {
  try {
    const url = new URL(value);
    if (url.origin !== 'https://pagos.athmovilapp.com' || url.username || url.password ||
        url.pathname !== '/pagoPorCodigo.html' || url.hash ||
        !/^\?id=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(url.search)) return '';
    return url.href;
  } catch {
    return '';
  }
};
