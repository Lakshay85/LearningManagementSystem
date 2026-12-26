import { authAPI } from "../utils/api";
import SignupForm from "./SignupForm";

const FacultySignup = () => <SignupForm role="teacher" intro="Publish courses, hold live classes and see how your students are doing." create={authAPI.facultySignup} destination="/faculty/dashboard" />;

export default FacultySignup;
