import { useState, useEffect } from "react";
import { Camera } from "lucide-react";
import { Avatar, Button, Card, Field, Notice } from "../../../components/ui";
import { useAuth } from "../../../hooks/useAuth";
import facultyApi from "../../../utils/facultyApi";

const ProfileSettings = () => {
    const { user: authUser, refreshUser } = useAuth();
    const [formData, setFormData] = useState({
        firstName: "",
        lastName: "",
        email: "",
        profilePicture: "",
    });
    const [isLoading, setIsLoading] = useState(false);
    const [imagePreview, setImagePreview] = useState(null);
    const [imageFile, setImageFile] = useState(null);
    const [message, setMessage] = useState({ type: "", content: "" });

    useEffect(() => {
        if (authUser) {
            setFormData({
                firstName: authUser.firstName || "",
                lastName: authUser.lastName || "",
                email: authUser.email || "",
                profilePicture: authUser.profilePictureUrl || "",
            });
            setImagePreview(authUser.profilePictureUrl);
        }
    }, [authUser]);

    const handleImageChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            // Validate file size (e.g. 5MB)
            if (file.size > 5 * 1024 * 1024) {
                setMessage({ type: "error", content: "The photo must be smaller than 5 MB." });
                return;
            }

            setImageFile(file);
            const reader = new FileReader();
            reader.onloadend = () => {
                setImagePreview(reader.result);
            };
            reader.readAsDataURL(file);
            setMessage({ type: "", content: "" });
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setMessage({ type: "", content: "" });

        try {
            let profileUpdated = false;

            // 1. Update Profile Info if changed
            if (formData.firstName !== authUser?.firstName || formData.lastName !== authUser?.lastName) {
                await facultyApi.updateProfile({
                    firstName: formData.firstName,
                    lastName: formData.lastName
                });
                profileUpdated = true;
            }

            // 2. Upload Image if changed
            if (imageFile) {
                const formDataUpload = new FormData();
                formDataUpload.append("file", imageFile);
                await facultyApi.uploadProfilePicture(formDataUpload);
                profileUpdated = true;
            }

            if (profileUpdated) {
                // Refresh user data from backend
                await refreshUser();
                setMessage({ type: "success", content: "Your profile was saved." });
                setImageFile(null);
            } else {
                setMessage({ type: "info", content: "There is nothing new to save." });
            }
        } catch (error) {
            console.error(error);
            setMessage({
                type: "error",
                content: error.message || "Your profile could not be saved."
            });
        } finally {
            setIsLoading(false);
        }
    };

    const picture = { ...authUser, firstName: formData.firstName, lastName: formData.lastName, profilePictureUrl: imagePreview, profilePicture: null };

    return (
        <Card title="Profile" description="Students see your name and photo on your courses.">
            <form onSubmit={handleSubmit} className="space-y-5 max-w-lg">
                <div className="flex items-center gap-4">
                    <Avatar user={picture} size={64} />
                    <div>
                        <label className="btn btn-secondary btn-sm">
                            <Camera aria-hidden="true" /> Choose a photo
                            <input type="file" className="sr-only" accept="image/*" onChange={handleImageChange} />
                        </label>
                        <p className="field-hint">JPG or PNG, up to 5 MB</p>
                    </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field id="firstName" label="First name" autoComplete="given-name" required value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} />
                    <Field id="lastName" label="Last name" autoComplete="family-name" required value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} />
                </div>
                <Field id="email" label="Email" hint="Ask an administrator if you need another address." disabled readOnly value={formData.email} />
                {message.content && <Notice kind={message.type}>{message.content}</Notice>}
                <Button type="submit" variant="primary" loading={isLoading}>Save</Button>
            </form>
        </Card>
    );
};

export default ProfileSettings;
