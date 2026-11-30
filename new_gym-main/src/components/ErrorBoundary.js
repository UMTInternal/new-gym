import PropTypes from "prop-types";
import { Component } from "react";
import { Button, Card, Container } from "@mui/material";
import EmptyState from "./EmptyState";

// Keeps a crash in one page from blanking the whole app. Give it a `key` (e.g. the
// current path) so moving to another page resets it.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Page crashed:", error, info.componentStack); // eslint-disable-line no-console
  }

  render() {
    const { error } = this.state;
    const { children } = this.props;
    if (!error) return children;
    return (
      <Container maxWidth="sm" sx={{ mt: 6 }}>
        <Card>
          <EmptyState
            icon="eva:alert-triangle-outline"
            title="Something went wrong on this page"
            description="Reload the page to try again. If it keeps happening, note what you were doing and report it."
            action={
              <Button variant="contained" onClick={() => window.location.reload()}>
                Reload page
              </Button>
            }
          />
        </Card>
      </Container>
    );
  }
}

ErrorBoundary.propTypes = { children: PropTypes.node };
