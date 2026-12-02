import { NextResponse } from "next/server";

/**
 * Health check endpoint for monitoring service availability
 * Used for development verification and production monitoring
 * 
 * @returns JSON response with service status and timestamp
 */
export async function GET() {
  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    service: "resident-pwa",
    version: process.env.npm_package_version || "unknown",
    environment: process.env.NODE_ENV || "development",
    routes: {
      // Critical routes that should always be accessible
      register: true,
      login: true,
      home: true,
      chat: true,
      requests: true,
      profile: true,
      announcements: true,
    },
  });
}
