// The rules' size limits on profile fields (firestore.rules, profileFieldsOk) —
// given to the inputs as maxLength, so a form never writes something the rules refuse.
export const FIELD_MAX = { name: 120, username: 60, telegram: 80, phone: 40, city: 100, branch: 100, currentSchool: 200, dreamUniversity: 200, major: 200, socialLinkedin: 200, socialInstagram: 200 };
