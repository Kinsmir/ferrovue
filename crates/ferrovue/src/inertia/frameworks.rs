use super::{App, Error, Inertia, Request, Shared, Visit};

fn inertia(app: Option<App>, request: Request, shared: Option<Shared>) -> Result<Inertia, Error> {
    let app = app.or_else(App::installed).ok_or_else(|| {
        Error::new(
            "the request has no `ferrovue::inertia::App`: add one as a request extension \
             (axum, Laravel Rust) or as `app_data` (actix-web), or call `App::install` once",
        )
    })?;
    let inertia = Inertia::new(app, request);
    Ok(match shared {
        Some(shared) => inertia.with_shared(shared),
        None => inertia,
    })
}

#[cfg(feature = "axum")]
#[cfg_attr(docsrs, doc(cfg(feature = "axum")))]
impl<S: Send + Sync> axum_core::extract::FromRequestParts<S> for Inertia {
    type Rejection = Error;

    async fn from_request_parts(
        parts: &mut http::request::Parts,
        _state: &S,
    ) -> Result<Self, Self::Rejection> {
        inertia(
            parts.extensions.get::<App>().cloned(),
            Request::from_parts(parts),
            parts.extensions.get::<Shared>().cloned(),
        )
    }
}

#[cfg(feature = "axum")]
#[cfg_attr(docsrs, doc(cfg(feature = "axum")))]
impl axum_core::response::IntoResponse for Visit {
    fn into_response(self) -> axum_core::response::Response {
        let status = http::StatusCode::from_u16(self.status())
            .unwrap_or(http::StatusCode::INTERNAL_SERVER_ERROR);
        let headers = self.headers();
        let mut response =
            axum_core::response::Response::new(axum_core::body::Body::from(self.into_body()));
        *response.status_mut() = status;
        for (name, value) in headers {
            if let Ok(value) = http::HeaderValue::try_from(value) {
                response.headers_mut().insert(name, value);
            }
        }
        response
    }
}

#[cfg(feature = "axum")]
#[cfg_attr(docsrs, doc(cfg(feature = "axum")))]
impl axum_core::response::IntoResponse for Error {
    fn into_response(self) -> axum_core::response::Response {
        let mut response =
            axum_core::response::Response::new(axum_core::body::Body::from(self.body()));
        *response.status_mut() = http::StatusCode::INTERNAL_SERVER_ERROR;
        response.headers_mut().insert(
            http::header::CONTENT_TYPE,
            http::HeaderValue::from_static("text/plain; charset=utf-8"),
        );
        response
    }
}

#[cfg(feature = "laravel")]
#[cfg_attr(docsrs, doc(cfg(feature = "laravel")))]
impl laravel::http::IntoResponse for Visit {
    fn into_response(self) -> laravel::http::Response {
        laravel::http::Response::from_http(axum_core::response::IntoResponse::into_response(self))
    }
}

#[cfg(feature = "laravel")]
#[cfg_attr(docsrs, doc(cfg(feature = "laravel")))]
impl laravel::http::IntoResponse for Error {
    fn into_response(self) -> laravel::http::Response {
        laravel::http::Response::from_http(axum_core::response::IntoResponse::into_response(self))
    }
}

#[cfg(feature = "actix-web")]
fn actix_request(request: &actix_web::HttpRequest) -> Request {
    let url = request
        .uri()
        .path_and_query()
        .map_or("/", actix_web::http::uri::PathAndQuery::as_str);
    Request::new(request.method().as_str(), url).read_headers(|name| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
    })
}

#[cfg(feature = "actix-web")]
#[cfg_attr(docsrs, doc(cfg(feature = "actix-web")))]
impl actix_web::FromRequest for Inertia {
    type Error = Error;
    type Future = std::future::Ready<Result<Self, Error>>;

    fn from_request(
        request: &actix_web::HttpRequest,
        _payload: &mut actix_web::dev::Payload,
    ) -> Self::Future {
        use actix_web::HttpMessage;
        std::future::ready(inertia(
            request.app_data::<App>().cloned(),
            actix_request(request),
            request.extensions().get::<Shared>().cloned(),
        ))
    }
}

#[cfg(feature = "actix-web")]
#[cfg_attr(docsrs, doc(cfg(feature = "actix-web")))]
impl actix_web::Responder for Visit {
    type Body = actix_web::body::BoxBody;

    fn respond_to(self, _: &actix_web::HttpRequest) -> actix_web::HttpResponse {
        let status = actix_web::http::StatusCode::from_u16(self.status())
            .unwrap_or(actix_web::http::StatusCode::INTERNAL_SERVER_ERROR);
        let mut response = actix_web::HttpResponse::build(status);
        for header in self.headers() {
            response.insert_header(header);
        }
        response.body(self.into_body())
    }
}

#[cfg(feature = "actix-web")]
#[cfg_attr(docsrs, doc(cfg(feature = "actix-web")))]
impl actix_web::ResponseError for Error {
    fn status_code(&self) -> actix_web::http::StatusCode {
        actix_web::http::StatusCode::INTERNAL_SERVER_ERROR
    }

    fn error_response(&self) -> actix_web::HttpResponse {
        actix_web::HttpResponse::InternalServerError()
            .content_type("text/plain; charset=utf-8")
            .body(self.body())
    }
}
