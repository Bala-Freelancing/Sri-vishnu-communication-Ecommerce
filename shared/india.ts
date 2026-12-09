// Indian phone helpers shared by the store, the admin app and the Worker.

/** WhatsApp number (91 + 10 digits) for an Indian mobile, or null if it isn't one. */
export function whatsAppNumber(phone: string): string | null {
  const d = phone.replace(/\D/g, "").replace(/^0+/, "");
  const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d;
  return /^[6-9]\d{9}$/.test(ten) ? `91${ten}` : null;
}

/**
 * A click-to-chat link that opens WhatsApp with `text` typed in, addressed to
 * the shop's own account (no paid API). Empty string when no valid number.
 */
export function whatsAppLink(phone: string, text: string): string {
  const number = whatsAppNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : "";
}

/** `tel:` link for a phone number as typed, or empty string if it has no digits. */
export function telHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  return /\d/.test(cleaned) ? `tel:${cleaned}` : "";
}

/** The 10-digit mobile number (no country code) from what a customer typed, or null if it isn't an Indian mobile. */
export function indianMobile(phone: string): string | null {
  const number = whatsAppNumber(phone);
  return number ? number.slice(2) : null;
}
