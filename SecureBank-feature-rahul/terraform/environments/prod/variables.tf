variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "db_password" {
  type      = string
  sensitive = true
}

variable "backup_bucket_name" {
  type    = string
  default = "securebank-prod-backups-939628367535"
}
