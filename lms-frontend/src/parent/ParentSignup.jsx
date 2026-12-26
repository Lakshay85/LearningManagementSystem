import SignupForm from "../components/SignupForm";
import familyApi from "../utils/familyApi";

const ParentSignup = () => (
  <SignupForm role="parent" intro="Follow what your child learns. Next, you enter the code your child gets under Settings, Parents." create={familyApi.signup} destination="/parent/dashboard" />
);

export default ParentSignup;
