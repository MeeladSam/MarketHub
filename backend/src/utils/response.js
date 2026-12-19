'use strict';

function sendSuccess(res, data, message = 'Request completed successfully', statusCode = 200) {
  return res.status(statusCode).json({ success: true, data, message });
}

/** Paginated envelope: data = { items, page, limit, total, totalPages }. */
function sendPaginated(res, items, pagination, message = 'Request completed successfully') {
  const { page, limit, total, totalPages } = pagination;
  return res.status(200).json({
    success: true,
    data: { items, page, limit, total, totalPages },
    message,
  });
}

module.exports = { sendSuccess, sendPaginated };