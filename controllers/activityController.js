
const Activity = require("../models/Activity");
const Project = require("../models/Project");

exports.getActivities = async (req, res) => {
    try {
        const project = await Project.findById(req.params.projectId);

        if (!project) {
            return res.status(404).json({
                message: "Project not found"
            });
        }

        const isMember = project.members.some(
            id => id.toString() === req.user._id.toString()
        );

        if (!isMember) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        const activities = await Activity.find({
            project: project._id
        })
            .populate("user", "name email")
            .sort({ createdAt: -1 })
            .limit(50);

        res.json(activities);

    } catch (error) {
        res.status(500).json({
            message: error.message
        });
    }
};