"use server";

import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";

const MAX_MESSAGES_PER_DAY = 3;
const ONE_DAY = 24 * 60 * 60 * 1000;
const COOKIE_NAME = "contact_limit";

function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

// ← ADD THIS
export async function OPTIONS(req: NextRequest) {
  const origin = req.headers.get("origin") ?? "";
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}
const ALLOWED_ORIGINS = [
    "https://workshopjs.pl",
    "https://www.workshopjs.pl",
    "http://localhost:3000",
    "http://localhost:3001"
  ];


export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin") ?? "";
  if (!ALLOWED_ORIGINS.includes(origin)) {
    return NextResponse.json(
        { error: "Forbidden origin" },
        { status: 403, headers: corsHeaders(origin) }
      );
  }  try {

    if (!req.headers.get("content-type")?.includes("application/json")) {
      return NextResponse.json(
        { error: "Invalid content type" },
        { status: 415, headers: corsHeaders(origin) }  // ← WAS MISSING
      );
    }

    const { name, phone, message } = await req.json();

    if (!name || !message || !phone) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400, headers: corsHeaders(origin) }  // ← WAS MISSING
      );
    }

    const rawCookie = req.cookies.get(COOKIE_NAME)?.value;
    let count = 0;
    let lastReset = Date.now();

    if (rawCookie) {
      try {
        const decoded = JSON.parse(
          Buffer.from(rawCookie, "base64").toString("utf-8")
        );
        count = decoded.count ?? 0;
        lastReset = decoded.lastReset ?? lastReset;
      } catch {
        count = 0;
        lastReset = Date.now();
      }
    }

    const now = Date.now();

    if (now - lastReset >= ONE_DAY) {
      count = 0;
      lastReset = now;
    }

    if (count >= MAX_MESSAGES_PER_DAY) {
      return NextResponse.json(
        { error: "Too many messages sent today." },
        { status: 429, headers: corsHeaders(origin) }  // ← WAS MISSING
      );
    }

    if (count <= 2) {
      const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 587,
        secure: false,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD,
        },
      });

      await transporter.sendMail({
        to: "storivakontakt@gmail.com",
        subject: `Zlecenie from: ${name} (${phone})`,
        html: message,
      });
    }

    const newCookieValue = Buffer.from(
      JSON.stringify({ count: count + 1, lastReset })
    ).toString("base64");

    const res = NextResponse.json(
      { success: true },
      { headers: corsHeaders(origin) }
    );

    res.cookies.set(COOKIE_NAME, newCookieValue, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production", // ← fixes localhost
    sameSite: "lax",
    maxAge: 60 * 60 * 24,
  });

    return res;
  } catch (err) {
    console.error("Contact API error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: corsHeaders(origin) }  // ← WAS MISSING
    );
  }
}