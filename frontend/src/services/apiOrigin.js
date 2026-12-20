// All browser clients use one origin, including login, catalog, checkout and Store Access.
const origin = import.meta.env?.VITE_API_URL || 'http://localhost:5000'
export default origin.replace(/\/+$/, '')
