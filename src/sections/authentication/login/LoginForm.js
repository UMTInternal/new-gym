import * as Yup from "yup";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useFormik, Form, FormikProvider } from "formik";
import Axios from "axios";
// material
import { Stack, TextField, IconButton, InputAdornment, Alert } from "@mui/material";
import { LoadingButton } from "@mui/lab";
// component
import Iconify from "../../../components/Iconify";
import { api, errorMessage, setAuthToken, loadSession } from "../../../utils/api";

// ----------------------------------------------------------------------

const LoginSchema = Yup.object().shape({
  username: Yup.string().trim().required("Username or email is required"),
  password: Yup.string().required("Password is required"),
});

export default function LoginForm() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [mfaNeeded, setMfaNeeded] = useState(false);
  const [error, setError] = useState("");
  const usernameRef = useRef(null);

  // Focus after mount (MUI's autoFocus leaves the outlined label's notch closed)
  useEffect(() => {
    const id = setTimeout(() => usernameRef.current?.focus(), 0);
    return () => clearTimeout(id);
  }, []);

  const formik = useFormik({
    initialValues: { username: "", password: "", mfaCode: "" },
    validationSchema: LoginSchema,
    onSubmit: async (values) => {
      setError("");
      try {
        const { data } = await Axios.post(api("/api/auth/signin"), {
          username: values.username.trim(),
          password: values.password,
          ...(values.mfaCode ? { mfaCode: values.mfaCode.trim() } : {}),
        });
        localStorage.setItem("user", JSON.stringify(data));
        setAuthToken(data.accessToken);
        await loadSession();
        navigate("/dashboard/app", { replace: true });
      } catch (err) {
        const status = err.response?.status;
        if (err.response?.data?.mfaRequired) {
          setMfaNeeded(true);
          setError(err.response.data.message || "Enter your 6-digit MFA authenticator code.");
        } else {
          setError(
            status === 401 || status === 404 ? "Incorrect username or password." : errorMessage(err, "Could not sign in")
          );
        }
      }
    },
  });

  const { errors, touched, isSubmitting, handleSubmit, getFieldProps } = formik;

  return (
    <FormikProvider value={formik}>
      <Form autoComplete="on" noValidate onSubmit={handleSubmit}>
        <Stack spacing={3}>
          {error && (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          )}

          <TextField
            fullWidth
            inputRef={usernameRef}
            autoComplete="username"
            type="text"
            label="Username or Email"
            {...getFieldProps("username")}
            error={Boolean(touched.username && errors.username)}
            helperText={touched.username && errors.username}
          />

          <TextField
            fullWidth
            autoComplete="current-password"
            type={showPassword ? "text" : "password"}
            label="Password"
            {...getFieldProps("password")}
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => setShowPassword((show) => !show)}
                    edge="end"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <Iconify icon={showPassword ? "eva:eye-fill" : "eva:eye-off-fill"} />
                  </IconButton>
                </InputAdornment>
              ),
            }}
            error={Boolean(touched.password && errors.password)}
            helperText={touched.password && errors.password}
          />

          {mfaNeeded && (
            <TextField
              fullWidth
              type="text"
              label="Authenticator Code (6 digits)"
              {...getFieldProps("mfaCode")}
            />
          )}

          <LoadingButton fullWidth size="large" type="submit" variant="contained" loading={isSubmitting}>
            Sign in
          </LoadingButton>
        </Stack>
      </Form>
    </FormikProvider>
  );
}
