// Form fields that customer-facing forms (orders, pre-bookings) share, so the rules stay identical.
import { z } from "zod";
import { indianMobile } from "./india";

export const customerName = z.string().trim().min(1, "Enter your name").max(80, "Keep your name under 80 characters");

/** A 10-digit Indian mobile number, whatever way it was typed (spaces, +91, leading 0). */
export const customerPhone = z
  .string()
  .trim()
  .max(20, "Enter a 10-digit mobile number")
  .transform((v, ctx) => {
    const ten = indianMobile(v);
    if (!ten) ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile number, such as 98765 43210" });
    return ten ?? "";
  });

export const customerNote = z.string().trim().max(300, "Keep the note under 300 characters");
