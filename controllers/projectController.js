
const Project = require("../models/Project");
const Activity = require("../models/Activity");

const isMember = (project, userId) =>
    project.members.some(member =>
        (member._id || member).toString() === userId.toString()
    );

const addActivity = async (req, projectId, action, description) => {
    const activity = await Activity.create({
        project: projectId,
        user: req.user._id,
        action,
        description
    });

    const populated = await activity.populate(
        "user",
        "name email"
    );

    req.app.get("io")
        .to(projectId.toString())
        .emit("newActivity", populated);

    return populated;
};

// CREATE PROJECT
exports.createProject = async (req, res) => {
    try {
        const { name, description, status, priority } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                message: "Project name is required"
            });
        }

        const project = await Project.create({
            name,
            description,
            status,
            priority,
            createdBy: req.user._id,
            members: [req.user._id]
        });

        const populated = await Project.findById(project._id)
            .populate("createdBy", "name email")
            .populate("members", "name email");

        await addActivity(
            req,
            project._id,
            "PROJECT_CREATED",
            `${req.user.name} created project "${project.name}"`
        );

        req.app.get("io")
            .to(`user:${req.user._id}`)
            .emit("projectCreated", populated);

        res.status(201).json({
            message: "Project created successfully",
            project: populated
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// GET ALL PROJECTS
exports.getProjects = async (req, res) => {
    try {
        const projects = await Project.find({
            members: req.user._id
        })
            .populate("createdBy", "name email")
            .populate("members", "name email")
            .sort({ createdAt: -1 });

        res.json(projects);

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// GET SINGLE PROJECT
exports.getProjectById = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id)
            .populate("createdBy", "name email")
            .populate("members", "name email");

        if (!project) {
            return res.status(404).json({
                message: "Project not found"
            });
        }

        if (!isMember(project, req.user._id)) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        res.json(project);

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// UPDATE PROJECT
exports.updateProject = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);

        if (!project) {
            return res.status(404).json({
                message: "Project not found"
            });
        }

        if (!isMember(project, req.user._id)) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        const allowed = ["name", "description", "status", "priority"];

        allowed.forEach(field => {
            if (req.body[field] !== undefined) {
                project[field] = req.body[field];
            }
        });

        await project.save();

        const populated = await Project.findById(project._id)
            .populate("createdBy", "name email")
            .populate("members", "name email");

        req.app.get("io")
            .to(project._id.toString())
            .emit("projectUpdated", populated);

        await addActivity(
            req,
            project._id,
            "PROJECT_UPDATED",
            `${req.user.name} updated project "${project.name}"`
        );

        res.json({
            message: "Project updated successfully",
            project: populated
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// DELETE PROJECT (creator only)
exports.deleteProject = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);

        if (!project) {
            return res.status(404).json({
                message: "Project not found"
            });
        }

        if (project.createdBy.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                message: "Only project creator can delete this project"
            });
        }

        const projectId = project._id.toString();

        await Promise.all([
            require("../models/Task").deleteMany({ project: projectId }),
            Activity.deleteMany({ project: projectId }),
            Project.findByIdAndDelete(projectId)
        ]);

        req.app.get("io").to(projectId).emit("projectDeleted", {
            projectId
        });

        res.json({
            message: "Project deleted successfully"
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// SEARCH PROJECTS
exports.searchProjects = async (req, res) => {
    try {
        const search = req.query.search || "";

        const projects = await Project.find({
            members: req.user._id,
            name: { $regex: search, $options: "i" }
        })
            .populate("members", "name email");

        res.json(projects);

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ADD MEMBER
exports.addMember = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);

        if (!project) {
            return res.status(404).json({
                message: "Project not found"
            });
        }

        if (project.createdBy.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                message: "Only project creator can add members"
            });
        }

        const User = require("../models/User");
        const member = await User.findById(req.body.userId);

        if (!member) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        if (project.members.some(id => id.toString() === member._id.toString())) {
            return res.status(409).json({
                message: "User is already a member"
            });
        }

        project.members.push(member._id);
        await project.save();

        const populated = await Project.findById(project._id)
            .populate("members", "name email")
            .populate("createdBy", "name email");

        const io = req.app.get("io");

        io.to(project._id.toString()).emit("memberAdded", populated);

        await addActivity(
            req,
            project._id,
            "MEMBER_ADDED",
            `${req.user.name} added ${member.name} to the project`
        );

        res.json({
            message: "Member added successfully",
            project: populated
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};