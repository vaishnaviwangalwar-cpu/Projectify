export function sendSuccess(res, data = null, message = 'Success', statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

export function sendCreated(res, data, message = 'Created successfully') {
  return sendSuccess(res, data, message, 201);
}

export function sendPagination(res, data, pagination) {
  const totalPages = Math.max(1, Math.ceil(pagination.total / pagination.limit));
  const page = Number(pagination.page);
  return res.status(200).json({
    success: true,
    data,
    pagination: {
      page,
      limit: Number(pagination.limit),
      total: pagination.total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  });
}
