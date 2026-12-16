// Fixed text for the Privacy, Terms and Delivery pages. Written to match how this site actually works
// (no online payment, orders confirmed on WhatsApp, pickup at the showroom). The owner must review it
// before launch; the date below changes whenever the text does.
import type { ShopSettings } from "../../shared/settings";

export const INFO_UPDATED = "16 December 2026";

export interface InfoText {
  title: string;
  description: string;
  intro: string;
  sections: { heading: string; paras: string[] }[];
}

const where = (shop: ShopSettings) => (shop.city ? `our showroom in ${shop.city}` : "our showroom");

export function privacyText(shop: ShopSettings): InfoText {
  return {
    title: "Privacy",
    description: `How ${shop.shopName} uses the details you give when you order or pre-book.`,
    intro: `This page explains what ${shop.shopName} collects through this website and what we do with it.`,
    sections: [
      {
        heading: "What we collect",
        paras: [
          "When you send an order request or a pre-booking, we save your name, your mobile number, the products you chose, whether you want pickup or delivery, and any note you write.",
          "To stop abuse of the forms we also keep a one-way code made from your internet address. It cannot be turned back into the address.",
          "Your cart is kept only in your own browser until you send an order. We do not use advertising or tracking cookies.",
        ],
      },
      {
        heading: "How we use it",
        paras: [
          "Only to confirm and fulfil your order or pre-booking: to call or message you about stock, price, pickup or delivery.",
          "The shop's staff can see your order in the shop's order book. We do not sell your details, and we do not share them with anyone for marketing.",
        ],
      },
      {
        heading: "WhatsApp",
        paras: [
          "When you continue to WhatsApp, your order (the products, total, your name, pickup or delivery and your note) is sent from your own WhatsApp account to the shop's number. WhatsApp is run by Meta and has its own privacy policy. You can skip that step: your order stays saved with us and the shop can call you instead.",
        ],
      },
      {
        heading: "Map",
        paras: ["The Contact page shows a Google map of the showroom, loaded from Google. Google's privacy policy applies to that map."],
      },
      {
        heading: "Your choices",
        paras: [
          `Ask us at any time to see, correct or remove your details by calling, messaging or visiting ${where(shop)}. Records needed for tax or warranty may have to be kept for the period the law requires.`,
        ],
      },
    ],
  };
}

export function termsText(shop: ShopSettings): InfoText {
  return {
    title: "Terms",
    description: `The terms for ordering and pre-booking from ${shop.shopName} through this website.`,
    intro: `These terms apply when you use this website to order or pre-book from ${shop.shopName}.`,
    sections: [
      {
        heading: "Prices and stock",
        paras: [
          "Prices are in Indian rupees and include GST. We update prices and stock regularly, but they can change before your order is confirmed.",
          "If a price or stock shown here is wrong, we will tell you before you pay, and you can cancel without any charge.",
        ],
      },
      {
        heading: "Orders",
        paras: [
          "An order sent from this website is a request. It becomes a sale only when the shop confirms it with you and you pay at the showroom or on delivery. Nothing is charged on this website.",
          "We may decline or cancel an order, for example when an item is out of stock or the details look wrong. We will tell you if we do.",
        ],
      },
      {
        heading: "Pre-bookings",
        paras: [
          "A pre-booking asks us to keep an upcoming product aside for you. Launch dates, prices and colours are set by the brands and can change; we confirm them with you when stock arrives.",
        ],
      },
      {
        heading: "Warranty and returns",
        paras: [
          "Products carry the manufacturer's warranty, handled through the brand's authorised service network. Keep your bill: it is your proof of purchase.",
          "Returns and replacements follow the brand's policy and the law. Please check a product before you take it away, and talk to us if anything is wrong.",
        ],
      },
      {
        heading: "Brands and pictures",
        paras: [
          "Brand names belong to their owners. Pictures on this site may be illustrations; the product you receive matches the model, version and colour on your order.",
        ],
      },
    ],
  };
}

export function shippingText(shop: ShopSettings): InfoText {
  return {
    title: "Delivery & pickup",
    description: `How pickup from the showroom and delivery work at ${shop.shopName}.`,
    intro: "How you get your products after the shop confirms your order.",
    sections: [
      {
        heading: "Pickup from the showroom",
        paras: [
          `Once we confirm your order, collect it from ${where(shop)}${shop.openingHours ? ` (open ${shop.openingHours})` : ""}. Bring the order number shown after you order.`,
        ],
      },
      {
        heading: "Delivery",
        paras: [
          "For large appliances and for customers nearby we can arrange delivery. Whether delivery is available, when, and any charge are agreed with you when the shop confirms the order.",
          "Installation of TVs, air conditioners and other appliances is usually done by the brand's service team; we help you book it.",
        ],
      },
      {
        heading: "Payment",
        paras: ["You pay at the showroom or on delivery, by the methods the shop accepts. Nothing is paid on this website."],
      },
    ],
  };
}
