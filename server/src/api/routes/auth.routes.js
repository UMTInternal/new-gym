const { verifySignUp, authJwt } = require("../middlewares");
const controller = require("../controllers/auth.controller");

module.exports = function (app) {
  app.use((req, res, next) => {
    res.header(
      "Access-Control-Allow-Headers",
      "x-access-token, Origin, Content-Type, Accept"
    );
    next();
  });
  app.post(
    "/api/auth/signup",
    [
      authJwt.firstUserOrAdmin,
      verifySignUp.checkDuplicateUsernameOrEmail,
      verifySignUp.checkRolesExisted,
    ],
    controller.signup
  );
  app.post("/api/auth/signin", controller.signin);
  app.get("/api/auth/me", [authJwt.verifyToken], controller.me);
  app.post("/api/auth/changePassword", [authJwt.verifyToken], controller.changePassword);
  app.post("/api/auth/mfa/setup", [authJwt.verifyToken], controller.setupMfa);
  app.post("/api/auth/mfa/verify", [authJwt.verifyToken], controller.verifyMfa);
  app.post("/api/auth/mfa/disable", [authJwt.verifyToken], controller.disableMfa);

  const staff = [authJwt.verifyToken, authJwt.can("staff.manage")];
  app.get("/api/users", staff, controller.getUsers);
  app.patch("/api/users/:id", staff, controller.updateUser);
  app.delete("/api/users/:id", staff, controller.deleteUser);

  app.get("/api/permissions", staff, controller.getPermissions);
  app.get("/api/roles", staff, controller.getRoles);
  app.post("/api/roles", staff, controller.addRole);
  app.patch("/api/roles/:id", staff, controller.updateRole);
  app.delete("/api/roles/:id", staff, controller.deleteRole);
};
