import { authAPI } from "../utils/api";
import SignupForm from "./SignupForm";

const Signup = () => <SignupForm role="student" intro="Join courses, take quizzes and ask the tutor whenever you are stuck." create={authAPI.signup} destination="/dashboard" />;

export default Signup;
