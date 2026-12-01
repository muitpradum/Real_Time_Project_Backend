
const Task = require("../models/Task");
const Project = require("../models/Project");
const Activity = require("../models/Activity");

const checkMember = (project, userId) =>
    project.members.some(
        member => member.toString() === userId.toString()
    );

const createActivity = async (req, projectId, action, description) => {
    const activity = await Activity.create({
        project: projectId,
        user: req.user._id,
        action,
        description
    });

    const populated = await activity.populate("user", "name email");

    req.app.get("io")
        .to(projectId.toString())
        .emit("newActivity", populated);

    return populated;
};

// GET PROJECT TASKS
exports.getTasks = async (req, res) => {
    try {
        const project = await Project.findById(req.params.projectId);

        if (!project) {
            return res.status(404).json({
                message: "Project not found"
            });
        }

        if (!checkMember(project, req.user._id)) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        const tasks = await Task.find({
            project: project._id
        })
            .populate("assignedTo", "name email")
            .sort({ createdAt: -1 });

        res.json(tasks);

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// CREATE TASK
exports.createTask = async (req, res) => {
    try {
        const {
            title,
            description,
            priority,
            assignedTo,
            dueDate
        } = req.body;

        const project = await Project.findById(req.params.projectId);

        if (!project) {
            return res.status(404).json({
                message: "Project not found"
            });
        }

        if (!checkMember(project, req.user._id)) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        if (!title || !title.trim()) {
            return res.status(400).json({
                message: "Task title is required"
            });
        }

        if (assignedTo &&
            !project.members.some(id => id.toString() === assignedTo)) {
            return res.status(400).json({
                message: "Assigned user must be a project member"
            });
        }

        const task = await Task.create({
            title,
            description,
            priority,
            assignedTo: assignedTo || null,
            dueDate: dueDate || null,
            project: project._id
        });

        const populated = await Task.findById(task._id)
            .populate("assignedTo", "name email");

        req.app.get("io")
            .to(project._id.toString())
            .emit("taskCreated", populated);

        await createActivity(
            req,
            project._id,
            "TASK_CREATED",
            `${req.user.name} created "${task.title}"`
        );

        res.status(201).json({
            message: "Task created successfully",
            task: populated
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// UPDATE TASK
exports.updateTask = async (req, res) => {
    try {
        const task = await Task.findById(req.params.id);

        if (!task) {
            return res.status(404).json({
                message: "Task not found"
            });
        }

        const project = await Project.findById(task.project);

        if (!checkMember(project, req.user._id)) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        const oldStatus = task.status;
        const oldAssignedTo = task.assignedTo?.toString();

        const allowed = [
            "title",
            "description",
            "status",
            "priority",
            "assignedTo",
            "dueDate"
        ];

        for (const field of allowed) {
            if (req.body[field] !== undefined) {
                task[field] = req.body[field];
            }
        }

        if (task.assignedTo &&
            !project.members.some(
                id => id.toString() === task.assignedTo.toString()
            )) {
            return res.status(400).json({
                message: "Assigned user must be a project member"
            });
        }

        await task.save();

        const populated = await Task.findById(task._id)
            .populate("assignedTo", "name email");

        const io = req.app.get("io");

        io.to(project._id.toString())
            .emit("taskUpdated", populated);

        if (oldStatus !== task.status) {
            await createActivity(
                req,
                project._id,
                "STATUS_CHANGED",
                `${req.user.name} changed "${task.title}" from ${oldStatus} to ${task.status}`
            );
        } else if (oldAssignedTo !== task.assignedTo?.toString()) {
            await createActivity(
                req,
                project._id,
                "TASK_ASSIGNED",
                `${req.user.name} reassigned "${task.title}"`
            );
        } else {
            await createActivity(
                req,
                project._id,
                "TASK_UPDATED",
                `${req.user.name} updated "${task.title}"`
            );
        }

        res.json({
            message: "Task updated successfully",
            task: populated
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// DELETE TASK
exports.deleteTask = async (req, res) => {
    try {
        const task = await Task.findById(req.params.id);

        if (!task) {
            return res.status(404).json({
                message: "Task not found"
            });
        }

        const project = await Project.findById(task.project);

        if (!checkMember(project, req.user._id)) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        const projectId = project._id.toString();
        const taskTitle = task.title;

        await task.deleteOne();

        req.app.get("io")
            .to(projectId)
            .emit("taskDeleted", { taskId: task._id });

        await createActivity(
            req,
            project._id,
            "TASK_DELETED",
            `${req.user.name} deleted "${taskTitle}"`
        );

        res.json({
            message: "Task deleted successfully"
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};