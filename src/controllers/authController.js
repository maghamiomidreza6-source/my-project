const authService = require('../services/authService');

exports.signup = (req, res, next) => {
  try {
    const result = authService.signup(req.body, req.ip || 'unknown');
    return res.status(201).json({
      success: true,
      message: 'Account registered successfully',
      token: result.token,
      data: result.user
    });
  } catch (err) {
    next(err);
  }
};

exports.signin = (req, res, next) => {
  try {
    const result = authService.signin(req.body, req.ip || 'unknown');
    return res.status(200).json({
      success: true,
      message: 'Signed in successfully',
      token: result.token,
      data: result.user
    });
  } catch (err) {
    next(err);
  }
};

exports.signout = (req, res, next) => {
  try {
    authService.signout(req.sessionToken, req.authUser, req.ip || 'unknown');
    return res.status(200).json({
      success: true,
      message: 'Session signed out and revoked'
    });
  } catch (err) {
    next(err);
  }
};

exports.getProfile = (req, res) => {
  return res.status(200).json({
    success: true,
    data: req.authUser
  });
};
