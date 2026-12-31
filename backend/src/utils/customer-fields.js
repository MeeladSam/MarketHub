// Count Unicode code points, including supplementary characters, as utf8mb4 VARCHAR does.
function customerFields(name, email) {
    const [first, ...rest] = name.trim().split(/\s+/u);
    const last = rest.join(' ');
    if (!first || [...first].length > 60 || [...last].length > 60) {
        return { error: 'Update your profile name. Use up to 60 characters for the first name and 60 for the remaining names combined.' };
    }
    if (email !== undefined && [...email].length > 190) {
        return { error: 'Use an email address of at most 190 characters. For an existing account, contact support.' };
    }
    return { first, last };
}

module.exports = { customerFields };
