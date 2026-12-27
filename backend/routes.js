// =============================================================================
// The router is built by a function rather than exported ready-made because
// some routes need their own rate limiter or body parser, and both are
// configured in server.js. Passing them in keeps every limit in one file and
// avoids routes.js and server.js importing each other.
// =============================================================================

import express from "express"

import { listProjects, createProject, updateProject } from "./controllers/projects.js"
import { getProfile, patchProfile } from "./controllers/profile.js"
import { getSite, patchSite } from "./controllers/site.js"
import { submitContact } from "./controllers/contact.js"
import { getTechstack, postTechstackItem, patchTechstackItem, deleteTechstackItem } from "./controllers/techstack.js"
import { getResume, uploadResume, deleteResume, downloadResume } from "./controllers/resume.js"

export function createApiRouter({ contactLimiter, downloadLimiter, pdfBody }) {
    const api = express.Router()

    // -----------------------------------------------------------------------
    // 📎 Projects — read all portfolio projects from the database
    // -----------------------------------------------------------------------
    api.get("/projects", listProjects)

    // -----------------------------------------------------------------------
    // 📎 Projects — create. Write-scoped key only: the read-scoped key the public
    // proxy holds cannot reach this, whatever the proxy forwards.
    // -----------------------------------------------------------------------
    api.post("/projects", createProject)

    // -----------------------------------------------------------------------
    // 📎 Projects — partial update. Write-scoped key only.
    // -----------------------------------------------------------------------
    api.patch("/projects/:id", updateProject)

    // -----------------------------------------------------------------------
    // 👤 Profile — the landing page's content block (issue #74).
    // -----------------------------------------------------------------------
    api.get("/profile", getProfile)
    api.patch("/profile", patchProfile)

    // -----------------------------------------------------------------------
    // 🖼️ Site — the content the footer renders.
    // -----------------------------------------------------------------------
    api.get("/site", getSite)
    api.patch("/site", patchSite)

    // -----------------------------------------------------------------------
    // Contact form — write a message to the database.
    //
    // This is the one write anonymous visitors can reach (the Pages proxy forwards
    // it), so it gets its own tight limiter on top of validation and the honeypot.
    // -----------------------------------------------------------------------
    api.post("/contact", contactLimiter, submitContact)

    // -----------------------------------------------------------------------
    // 📄 Resume (issue #148).
    // -----------------------------------------------------------------------
    api.get("/resume/download", downloadLimiter, downloadResume)
    api.get("/resume", getResume)

    // Write-scoped key only.
    api.post("/resume", pdfBody, uploadResume)
    api.delete("/resume", deleteResume)

    // -----------------------------------------------------------------------
    // 🧰 Techstack — read all items in the techstack table
    // -----------------------------------------------------------------------
    api.get("/techstack", getTechstack)
    api.post("/techstack", postTechstackItem)
    api.patch("/techstack/:id", patchTechstackItem)
    api.delete("/techstack/:id", deleteTechstackItem)

    return api
}
