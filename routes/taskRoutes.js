
const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");

const {
    getTasks,
    createTask,
    updateTask,
    deleteTask
} = require("../controllers/taskController");

router.use(protect);

router.get("/projects/:projectId/tasks", getTasks);

router.post("/projects/:projectId/tasks", createTask);

router.put("/:id", updateTask);

router.delete("/:id", deleteTask);

module.exports = router;