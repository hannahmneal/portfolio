// =============================================================================
// The router is built by a function rather than exported ready-made because
// the contact route needs its own rate limiter, and the limiters are
// configured in server.js. Passing it in keeps every limit in one file and
// avoids routes.js and server.js importing each other.
// =============================================================================

import express from "express"

import { listProjects, createProject, updateProject } from "./controllers/projects.js"
import { getProfile, patchProfile } from "./controllers/profile.js"
import { getSite, patchSite } from "./controllers/site.js"
import { submitContact } from "./controllers/contact.js"
import { getTechstack, postTechstackItem, patchTechstackItem, deleteTechstackItem } from "./controllers/techstack.js"

export function createApiRouter({ contactLimiter }) {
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
    // Techstack - read all items in the techstack table
    // -----------------------------------------------------------------------
    api.get("/techstack", getTechstack)
    api.post("/techstack", postTechstackItem)
    api.patch("/techstack/:id", patchTechstackItem)
    api.delete("/techstack/:id", deleteTechstackItem)

    return api
}
