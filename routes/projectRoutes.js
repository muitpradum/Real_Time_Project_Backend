
const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");

const {
    createProject,
    getProjects,
    getProjectById,
    updateProject,
    deleteProject,
    searchProjects,
    addMember
} = require("../controllers/projectController");

router.use(protect);

router.get("/search", searchProjects);
router.get("/", getProjects);
router.post("/", createProject);

router.get("/:id", getProjectById);
router.put("/:id", updateProject);
router.delete("/:id", deleteProject);

router.post("/:id/members", addMember);

module.exports = router;